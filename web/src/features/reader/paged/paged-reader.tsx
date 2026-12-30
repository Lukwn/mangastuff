import {
  type CSSProperties,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { LoadingText } from '../../../components/feedback';
import { buttonClass } from '../../../components/styles';
import type { ImageSize } from '../image-preloader';
import { type PagedFitMode, READER_BACKGROUND_CLASS, useReaderSettings } from '../reader-settings';
import type { ReaderViewHandle, StepDelta, StepOptions } from '../reader-view';
import { usePreloadedImages } from '../use-preloaded-images';
import { type Insets, NO_TRIM, canTrim, hasTrim, insetCss, measureMargins, pairMargins, shownArea } from './page-trim';
import { type Spread, buildSpreads, spreadIndexOf } from './spreads';
import { SCROLL_END_TOLERANCE_PX, remainingScroll, usePagedGestures } from './use-paged-gestures';
import { halfPageTransform, halfPageZoom } from './wide-zoom';

const PRELOAD_CONCURRENCY = 3;
/** Fraction of the viewport scrolled inside a tall page before turning it. */
const SCROLL_STEP = 0.85;
/** A wide page is seen whole this long before zooming into it. */
const ZOOM_DELAY_MS = 500;

/** What is on screen: a spread of pages, or the end-of-chapter panel. */
type Shown = Spread | 'end';
const keyOf = (shown: Shown | null) => (shown === null ? '' : shown === 'end' ? 'end' : shown.join(','));
const isWideSize = (size: ImageSize | undefined) => size !== undefined && size.width > size.height;

interface PagedReaderProps {
  ref?: Ref<ReaderViewHandle>;
  pages: readonly string[];
  initialPage: number;
  /** Two pages per spread (wide pages still alone). */
  double: boolean;
  coverOffset: boolean;
  rtl: boolean;
  fitMode: PagedFitMode;
  trimMargins: boolean;
  /** Screen fit: a wide page is read by halves where that makes it clearly bigger. */
  zoomWide: boolean;
  /** Lower-priority URLs to warm up (e.g. first pages of the next chapter). */
  extraPreloadUrls: readonly string[];
  /** Last visible page (progress) and first visible page (indicator). */
  onPageChange: (lastVisible: number, firstVisible: number) => void;
  onToggleChrome: () => void;
  /** Turning forward from the end panel (e.g. open the next chapter). */
  onPastEnd: () => void;
  /** When set (the series is over), turning past the last spread goes here, not to the end panel. */
  onFinish?: (() => void) | undefined;
  /** Turning back from the first spread (e.g. open the previous chapter). */
  onBeforeStart: () => void;
  /** Shown as an extra spread after the last one (end-of-chapter panel). */
  endPanel: ReactNode;
}

/**
 * Paged reader: one page or two-page spreads, LTR or RTL. A spread replaces the visible
 * one only once all its pages are decoded: while it loads, the previous spread stays on
 * screen (no blank flash). Target position is a page index; `pages.length` means the
 * end panel.
 */
export function PagedReader({
  ref,
  pages,
  initialPage,
  double,
  coverOffset,
  rtl,
  fitMode,
  trimMargins,
  zoomWide,
  extraPreloadUrls,
  onPageChange,
  onToggleChrome,
  onPastEnd,
  onFinish,
  onBeforeStart,
  endPanel,
}: PagedReaderProps) {
  const preloadAhead = useReaderSettings((state) => state.preloadAhead);
  const tapZones = useReaderSettings((state) => state.tapZones);
  const pageTransitions = useReaderSettings((state) => state.pageTransitions);
  const background = useReaderSettings((state) => state.background);

  const lastIndex = pages.length - 1;
  const endIndex = pages.length;
  const [target, setTarget] = useState(() => Math.min(Math.max(initialPage, 0), Math.max(lastIndex, 0)));
  const [shown, setShown] = useState<Shown | null>(null);

  // Real sizes drive spread detection (wide pages are never paired).
  const [sizes, setSizes] = useState<ReadonlyMap<number, ImageSize>>(() => new Map());
  const indexByUrl = useMemo(() => new Map(pages.map((url, index) => [url, index])), [pages]);
  // Measured with the size, so a page never changes on screen; also with the switch off.
  const [insets, setInsets] = useState<ReadonlyMap<number, Insets>>(() => new Map());
  const measured = useRef(new Set<number>());
  const handleSize = useCallback(
    (url: string, size: ImageSize, image: HTMLImageElement) => {
      const index = indexByUrl.get(url);
      if (index === undefined) return;
      if (canTrim() && !measured.current.has(index)) {
        measured.current.add(index);
        const found = measureMargins(image);
        setInsets((current) => new Map(current).set(index, found));
      }
      setSizes((current) => {
        const previous = current.get(index);
        if (previous?.width === size.width && previous.height === size.height) return current;
        return new Map(current).set(index, size);
      });
    },
    [indexByUrl],
  );

  const spreads = useMemo(
    () => buildSpreads(pages.length, (index) => isWideSize(sizes.get(index)), { double, coverOffset }),
    [pages.length, sizes, double, coverOffset],
  );
  const targetSpreadIndex = target >= endIndex ? -1 : spreadIndexOf(spreads, target);
  const targetSpread = useMemo<Shown>(
    () => (targetSpreadIndex < 0 ? 'end' : (spreads[targetSpreadIndex] ?? [target])),
    [spreads, targetSpreadIndex, target],
  );

  // Priority: target spread, forward, previous spread, what is on screen, warm-up.
  const wanted = useMemo(() => {
    const urls: string[] = [];
    const add = (index: number) => {
      const url = pages[index];
      if (url !== undefined && !urls.includes(url)) urls.push(url);
    };
    const anchorSpread = targetSpread === 'end' ? spreads[spreads.length - 1] : targetSpread;
    if (anchorSpread) {
      anchorSpread.forEach(add);
      const last = anchorSpread[anchorSpread.length - 1] as number;
      const ahead = preloadAhead + (double ? 1 : 0);
      for (let index = last + 1; index <= Math.min(lastIndex, last + ahead); index++) add(index);
      const anchorIndex = spreadIndexOf(spreads, anchorSpread[0] as number);
      spreads[anchorIndex - 1]?.forEach(add);
    }
    if (shown !== null && shown !== 'end') shown.forEach(add);
    for (const url of extraPreloadUrls) if (!urls.includes(url)) urls.push(url);
    return urls;
  }, [pages, spreads, targetSpread, preloadAhead, double, lastIndex, shown, extraPreloadUrls]);

  const { status, retry } = usePreloadedImages(wanted, PRELOAD_CONCURRENCY, handleSize);

  const targetFailed =
    targetSpread === 'end' ? undefined : targetSpread.find((index) => status.get(pages[index] ?? '') === 'error');
  const targetReady =
    targetSpread === 'end' || targetSpread.every((index) => status.get(pages[index] ?? '') === 'ready');
  // Half of a wide page in view, in reading order; null while it is seen whole.
  const [side, setSide] = useState<{ at: StepDelta; pan: boolean } | null>(null);
  // Swap only once the whole target spread is decoded (state adjusted during render).
  if (targetReady && keyOf(shown) !== keyOf(targetSpread)) {
    setShown(targetSpread);
    setSide(null);
  }

  const onPageChangeRef = useRef(onPageChange);
  const navigationRef = useRef({ onPastEnd, onFinish, onBeforeStart });
  useEffect(() => {
    onPageChangeRef.current = onPageChange;
    navigationRef.current = { onPastEnd, onFinish, onBeforeStart };
  });
  const visibleFirst = shown === null ? null : shown === 'end' ? lastIndex : (shown[0] as number);
  const visibleLast = shown === null ? null : shown === 'end' ? lastIndex : (shown[shown.length - 1] as number);
  useEffect(() => {
    if (visibleFirst !== null && visibleLast !== null) onPageChangeRef.current(visibleLast, visibleFirst);
  }, [visibleFirst, visibleLast]);

  const containerRef = useRef<HTMLDivElement>(null);
  const shownKey = keyOf(shown);
  const [viewport, setViewport] = useState<ImageSize>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => setViewport({ width: container.clientWidth, height: container.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const trimmed = trimMargins && canTrim();
  const half = useMemo(() => {
    if (!zoomWide || fitMode !== 'screen' || shown === null || shown === 'end' || shown.length !== 1) return null;
    const index = shown[0] as number;
    const size = sizes.get(index);
    if (!size) return null;
    const trim = (trimmed && insets.get(index)) || NO_TRIM;
    const area = shownArea(trim);
    return halfPageZoom(viewport, { width: size.width * area.width, height: size.height * area.height });
  }, [zoomWide, fitMode, shown, sizes, insets, trimmed, viewport]);

  /** Whether the last move was back: the page is then entered by its last half. */
  const cameBack = useRef(false);
  const zoomPending = half !== null && side === null;
  useEffect(() => {
    if (!zoomPending) return;
    const timer = window.setTimeout(() => {
      // Zoomed by hand meanwhile.
      if ((window.visualViewport?.scale ?? 1) > 1.01) return;
      setSide({ at: cameBack.current ? 1 : -1, pan: false });
    }, ZOOM_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [zoomPending, shownKey]);

  // Each new spread starts at its top (and at its reading-order start horizontally).
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.scrollTop = 0;
    container.scrollLeft = rtl ? container.scrollWidth : 0;
  }, [shownKey, fitMode, rtl]);

  const zoomable = half !== null;
  const latest = useRef({ target, shownKey, spreads, endIndex, zoomable, side });
  useEffect(() => {
    latest.current = { target, shownKey, spreads, endIndex, zoomable, side };
  });

  const turn = useCallback((delta: StepDelta) => {
    const { target: current, shownKey: onScreen, spreads: currentSpreads, endIndex: end } = latest.current;
    const { onPastEnd, onFinish } = navigationRef.current;
    const { zoomable: byHalves, side: at } = latest.current;
    // The other half of the page in view comes before the next page.
    if (byHalves && at && at.at !== delta && current < end && onScreen === currentSpreads[spreadIndexOf(currentSpreads, current)]?.join(',')) {
      const panned = { at: delta, pan: true };
      latest.current.side = panned;
      setSide(panned);
      return;
    }
    let next: number;
    if (current >= end) {
      if (delta > 0) return (onFinish ?? onPastEnd)();
      next = currentSpreads[currentSpreads.length - 1]?.[0] ?? 0;
    } else {
      const index = spreadIndexOf(currentSpreads, current);
      if (delta < 0 && index === 0) return navigationRef.current.onBeforeStart();
      next = delta > 0 ? (currentSpreads[index + 1]?.[0] ?? end) : (currentSpreads[index - 1]?.[0] ?? 0);
      if (next === end && onFinish) {
        // Not before the last page has been seen: its progress is saved when it shows.
        if (onScreen === currentSpreads[index]?.join(',')) onFinish();
        return;
      }
    }
    cameBack.current = delta < 0;
    latest.current.target = next;
    setTarget(next);
  }, []);

  const step = useCallback(
    (delta: StepDelta, options?: StepOptions) => {
      const container = containerRef.current;
      const { target: current, shownKey: onScreen, spreads: currentSpreads, endIndex: end } = latest.current;
      const targetKey = current >= end ? 'end' : (currentSpreads[spreadIndexOf(currentSpreads, current)]?.join(',') ?? '');
      if (options?.scrollFirst && container && onScreen === targetKey) {
        if (remainingScroll(container, delta) > SCROLL_END_TOLERANCE_PX) {
          container.scrollBy({
            top: delta * container.clientHeight * SCROLL_STEP,
            behavior: pageTransitions ? 'smooth' : 'auto',
          });
          return;
        }
      }
      turn(delta);
    },
    [turn, pageTransitions],
  );

  useImperativeHandle(
    ref,
    () => ({
      step,
      goToPage: (index) => {
        const next = Math.min(Math.max(index, 0), Math.max(lastIndex, 0));
        cameBack.current = false;
        latest.current.target = next;
        setTarget(next);
      },
    }),
    [step, lastIndex],
  );

  const swipeEnabled = fitMode === 'screen' || fitMode === 'width';
  const gestures = usePagedGestures({ containerRef, rtl, tapZones, swipeEnabled, turn, onToggleChrome });
  const loading = !targetReady && targetFailed === undefined;
  const zoomed = half !== null && side !== null;
  // Only with a transform, so a new page never animates from the previous one.
  const zoom =
    half && side
      ? {
          transform: halfPageTransform(half, side.at, rtl),
          className: !side.pan
            ? 'transition-transform duration-500 ease-in-out motion-reduce:transition-none'
            : pageTransitions
              ? 'transition-transform duration-300 ease-in-out motion-reduce:transition-none'
              : '',
        }
      : undefined;

  return (
    <div
      ref={containerRef}
      data-reader-view={double ? 'double' : 'single'}
      data-zoomed={zoomed || undefined}
      {...gestures}
      // Clip while zoomed: the enlarged page must not become something to scroll.
      className={`fixed inset-0 flex ${zoomed ? 'overflow-clip' : 'overflow-auto'} overscroll-contain select-none ${READER_BACKGROUND_CLASS[background]}`}
      style={{ touchAction: swipeEnabled ? 'pan-y pinch-zoom' : 'auto' }}
    >
      {shown === 'end' ? (
        <div className="m-auto w-full">{endPanel}</div>
      ) : shown !== null && shown.every((index) => status.get(pages[index] ?? '') === 'ready') ? (
        <SpreadView
          pages={pages}
          spread={shown}
          rtl={rtl}
          fitMode={fitMode}
          insets={trimmed ? insets : undefined}
          zoom={zoom}
        />
      ) : null}

      {targetFailed !== undefined ? (
        <div className="fixed inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 text-sm text-muted">
          <p>No se pudo cargar la página {targetFailed + 1}</p>
          <button
            type="button"
            onClick={() => retry(pages[targetFailed] ?? '')}
            className={buttonClass()}
          >
            Reintentar
          </button>
        </div>
      ) : loading && shown === null ? (
        <div className="fixed inset-0 flex items-center justify-center">
          <LoadingText>Cargando página…</LoadingText>
        </div>
      ) : loading ? (
        // Only appears if loading takes noticeably long (delayed fade-in).
        <div
          role="status"
          aria-label="Cargando página"
          className="pointer-events-none fixed top-1/2 left-1/2 size-10 -translate-1/2 animate-spin rounded-full border-2 border-white/20 border-t-obi opacity-100 transition-opacity delay-150 starting:opacity-0"
        />
      ) : null}
    </div>
  );
}

const WRAPPER_CLASS: Record<PagedFitMode, string> = {
  screen: 'h-full w-full',
  width: 'w-full items-start',
  height: 'h-full',
  original: 'items-start',
};

function imageClass(fitMode: PagedFitMode, pair: boolean, visualSide: 'left' | 'right'): string {
  switch (fitMode) {
    case 'screen':
      // Pages touch in the middle: each half aligns its image towards the gutter.
      return pair
        ? `h-full w-1/2 min-w-0 object-contain ${visualSide === 'left' ? 'object-right' : 'object-left'}`
        : 'h-full w-full object-contain';
    case 'width':
      return pair ? 'h-auto w-1/2' : 'h-auto w-full';
    case 'height':
      return 'h-full w-auto max-w-none';
    case 'original':
      return 'max-w-none';
  }
}

function SpreadView({
  pages,
  spread,
  rtl,
  fitMode,
  insets,
  zoom,
}: {
  pages: readonly string[];
  spread: Spread;
  rtl: boolean;
  fitMode: PagedFitMode;
  /** By page index; undefined when nothing is trimmed. */
  insets: ReadonlyMap<number, Insets> | undefined;
  /** Set while half of a wide page is in view. */
  zoom: { transform: string; className: string } | undefined;
}) {
  // Reading order → screen order: in RTL the first page of the spread goes on the right.
  const visual = rtl ? [...spread].reverse() : spread;
  const pair = spread.length > 1;
  const found = visual.map((index) => insets?.get(index) ?? NO_TRIM);
  const trims = pair ? pairMargins(found[0]!, found[1]!) : found;
  return (
    <div
      className={`m-auto flex shrink-0 ${WRAPPER_CLASS[fitMode]} ${zoom?.className ?? ''}`}
      style={zoom && { transform: zoom.transform }}
    >
      {visual.map((index, position) => {
        const trim = trims[position]!;
        const area = hasTrim(trim) ? shownArea(trim) : undefined;
        return (
          <img
            key={pages[index]}
            src={pages[index]}
            alt={`Página ${index + 1}`}
            data-page-index={index}
            draggable={false}
            // The picture becomes its shown part, so every fit keeps working.
            style={area && ({ objectViewBox: insetCss(area) } as CSSProperties)}
            data-trim={area && JSON.stringify(area)}
            className={`block shrink-0 [-webkit-touch-callout:none] ${imageClass(
              fitMode,
              pair,
              position === 0 ? 'left' : 'right',
            )}`}
          />
        );
      })}
    </div>
  );
}
