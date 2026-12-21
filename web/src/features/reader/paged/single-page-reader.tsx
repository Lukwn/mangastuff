import {
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
  type WheelEvent,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type PagedFitMode, useReaderSettings } from '../reader-settings';
import { type ReaderViewHandle, type StepDelta, type StepOptions, sideToDelta } from '../reader-view';
import { usePreloadedImages } from '../use-preloaded-images';

/** Decoded pages kept behind the current one (going back stays instant). */
const PAGES_BEHIND = 1;
const PRELOAD_CONCURRENCY = 3;
/** Fraction of the viewport scrolled inside a tall page before turning it. */
const SCROLL_STEP = 0.85;
/** Remaining scroll (px) under which a page counts as fully seen. */
const SCROLL_END_TOLERANCE_PX = 2;
const SWIPE_MIN_PX = 50;
const SWIPE_MAX_MS = 600;
/** A swipe ends in a click on some browsers: ignore clicks right after one. */
const SWIPE_CLICK_GUARD_MS = 350;
const WHEEL_MIN_DELTA = 30;
const WHEEL_THROTTLE_MS = 400;

const IMAGE_CLASS: Record<PagedFitMode, string> = {
  screen: 'h-full w-full object-contain',
  width: 'h-auto w-full',
  height: 'h-full w-auto max-w-none',
  original: 'max-w-none',
};

interface SinglePageReaderProps {
  ref?: Ref<ReaderViewHandle>;
  pages: readonly string[];
  initialPage: number;
  rtl: boolean;
  /** Lower-priority URLs to warm up (e.g. first pages of the next chapter). */
  extraPreloadUrls: readonly string[];
  onPageChange: (index: number) => void;
  onToggleChrome: () => void;
  /** Turning forward from the end panel (e.g. open the next chapter). */
  onPastEnd: () => void;
  /** Shown as an extra page after the last one (end-of-chapter panel). */
  endPanel: ReactNode;
}

/**
 * One page at a time, LTR or RTL. A page is only shown once decoded: while the
 * requested one is still loading, the previous page stays on screen (no blank flash).
 * Index `pages.length` is a virtual page holding the end panel.
 */
export function SinglePageReader({
  ref,
  pages,
  initialPage,
  rtl,
  extraPreloadUrls,
  onPageChange,
  onToggleChrome,
  onPastEnd,
  endPanel,
}: SinglePageReaderProps) {
  const fitMode = useReaderSettings((state) => state.pagedFitMode);
  const preloadAhead = useReaderSettings((state) => state.preloadAhead);

  const lastIndex = pages.length - 1;
  const endIndex = pages.length;
  const [target, setTarget] = useState(() => Math.min(Math.max(initialPage, 0), Math.max(lastIndex, 0)));
  const [shown, setShown] = useState<number | null>(null);

  const anchor = Math.min(target, lastIndex);
  const wanted = useMemo(() => {
    const urls: string[] = [];
    const add = (index: number) => {
      const url = pages[index];
      if (url !== undefined && !urls.includes(url)) urls.push(url);
    };
    // Priority: requested page, forward, behind, the page still on screen, warm-up.
    for (let index = anchor; index <= Math.min(lastIndex, anchor + preloadAhead); index++) add(index);
    for (let index = anchor - 1; index >= Math.max(0, anchor - PAGES_BEHIND); index--) add(index);
    if (shown !== null) add(shown);
    for (const url of extraPreloadUrls) if (!urls.includes(url)) urls.push(url);
    return urls;
  }, [pages, anchor, lastIndex, preloadAhead, shown, extraPreloadUrls]);

  const { status, retry } = usePreloadedImages(wanted, PRELOAD_CONCURRENCY, noop);

  const targetUrl = pages[target];
  const targetStatus = targetUrl === undefined ? undefined : status.get(targetUrl);
  const targetReady = target === endIndex || targetStatus === 'ready';
  // Swap only once the requested page is decoded (state adjusted during render).
  if (targetReady && shown !== target) setShown(target);

  const visiblePage = shown === null ? null : Math.min(shown, lastIndex);
  const onPageChangeRef = useRef(onPageChange);
  const onPastEndRef = useRef(onPastEnd);
  useEffect(() => {
    onPageChangeRef.current = onPageChange;
    onPastEndRef.current = onPastEnd;
  });
  useEffect(() => {
    if (visiblePage !== null) onPageChangeRef.current(visiblePage);
  }, [visiblePage]);

  // Each new page starts at its top (and at its reading-order start horizontally).
  const containerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.scrollTop = 0;
    container.scrollLeft = rtl ? container.scrollWidth : 0;
  }, [shown, fitMode, rtl]);

  const stateRef = useRef({ target, shown });
  useEffect(() => {
    stateRef.current = { target, shown };
  });

  const turn = (delta: StepDelta) => {
    const current = stateRef.current.target;
    if (delta > 0 && current >= endIndex) {
      onPastEndRef.current();
      return;
    }
    const next = Math.min(Math.max(current + delta, 0), endIndex);
    stateRef.current.target = next;
    setTarget(next);
  };

  const step = (delta: StepDelta, options?: StepOptions) => {
    const container = containerRef.current;
    const { target: current, shown: onScreen } = stateRef.current;
    if (options?.scrollFirst && container && current === onScreen) {
      const remaining =
        delta > 0 ? container.scrollHeight - container.clientHeight - container.scrollTop : container.scrollTop;
      if (remaining > SCROLL_END_TOLERANCE_PX) {
        container.scrollBy({ top: delta * container.clientHeight * SCROLL_STEP, behavior: 'smooth' });
        return;
      }
    }
    turn(delta);
  };

  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  });

  useImperativeHandle(
    ref,
    () => ({
      step: (delta, options) => stepRef.current(delta, options),
      goToPage: (index) => {
        const next = Math.min(Math.max(index, 0), Math.max(lastIndex, 0));
        stateRef.current.target = next;
        setTarget(next);
      },
    }),
    [lastIndex],
  );

  // Tap zones: left / right 30% turn the page (per direction), middle = controls.
  const lastSwipeAt = useRef(0);
  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button, a')) return;
    if (performance.now() - lastSwipeAt.current < SWIPE_CLICK_GUARD_MS) return;
    const position = event.clientX / window.innerWidth;
    if (position < 0.3) turn(sideToDelta('left', rtl));
    else if (position > 0.7) turn(sideToDelta('right', rtl));
    else onToggleChrome();
  };

  // Horizontal swipes, only where the page does not scroll sideways itself.
  const swipeEnabled = fitMode === 'screen' || fitMode === 'width';
  const swipeStart = useRef<{ x: number; y: number; time: number } | null>(null);
  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    swipeStart.current =
      swipeEnabled && event.pointerType !== 'mouse'
        ? { x: event.clientX, y: event.clientY, time: performance.now() }
        : null;
  };
  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (performance.now() - start.time > SWIPE_MAX_MS) return;
    lastSwipeAt.current = performance.now();
    // Finger moving left brings in what lies to the right.
    turn(sideToDelta(dx < 0 ? 'right' : 'left', rtl));
  };

  // Mouse wheel turns the page once the page itself cannot scroll further that way.
  const lastWheelAt = useRef(0);
  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (Math.abs(event.deltaY) < WHEEL_MIN_DELTA || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const container = containerRef.current;
    if (!container) return;
    const delta: StepDelta = event.deltaY > 0 ? 1 : -1;
    const remaining =
      delta > 0 ? container.scrollHeight - container.clientHeight - container.scrollTop : container.scrollTop;
    if (remaining > SCROLL_END_TOLERANCE_PX) return;
    const now = performance.now();
    if (now - lastWheelAt.current < WHEEL_THROTTLE_MS) return;
    lastWheelAt.current = now;
    turn(delta);
  };

  const shownUrl = shown === null ? undefined : pages[shown];
  const loading = !targetReady && targetStatus !== 'error';

  return (
    <div
      ref={containerRef}
      data-reader-view="single"
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        swipeStart.current = null;
      }}
      onWheel={handleWheel}
      className="fixed inset-0 flex overflow-auto overscroll-contain bg-black select-none"
      style={{ touchAction: swipeEnabled ? 'pan-y pinch-zoom' : 'auto' }}
    >
      {shown === endIndex ? (
        <div className="m-auto w-full">{endPanel}</div>
      ) : shownUrl !== undefined && shown !== null && status.get(shownUrl) === 'ready' ? (
        <img
          key={shownUrl}
          src={shownUrl}
          alt={`Página ${shown + 1}`}
          data-page-index={shown}
          draggable={false}
          className={`m-auto block shrink-0 [-webkit-touch-callout:none] ${IMAGE_CLASS[fitMode]}`}
        />
      ) : null}

      {targetStatus === 'error' && targetUrl !== undefined ? (
        <div className="fixed inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 text-sm text-neutral-400">
          <p>No se pudo cargar la página {target + 1}</p>
          <button
            type="button"
            onClick={() => retry(targetUrl)}
            className="rounded-md bg-neutral-800 px-4 py-2 text-neutral-100 hover:bg-neutral-700"
          >
            Reintentar
          </button>
        </div>
      ) : loading && shown === null ? (
        <p className="fixed inset-0 flex items-center justify-center text-sm text-neutral-500">Cargando página…</p>
      ) : loading ? (
        // Only appears if loading takes noticeably long (delayed fade-in).
        <div
          role="status"
          aria-label="Cargando página"
          className="pointer-events-none fixed top-1/2 left-1/2 size-10 -translate-1/2 animate-spin rounded-full border-2 border-neutral-600 border-t-neutral-100 opacity-100 transition-opacity delay-150 starting:opacity-0"
        />
      ) : null}
    </div>
  );
}

function noop() {}
