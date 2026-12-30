import {
  type MouseEvent,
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
import type { ImageSize } from '../image-preloader';
import { type CascadeWidthMode, useCascadeMaxWidthCss, useReaderSettings } from '../reader-settings';
import type { ReaderViewHandle, StepDelta } from '../reader-view';
import { scrollByScreen } from '../scroll';
import { isControlTarget, resolveTapZone } from '../tap-zones';
import { usePreloadedImages } from '../use-preloaded-images';
import { CascadePage } from './cascade-page';
import { isStrip, pageBox } from './page-layout';

/** Decoded pages kept behind the current one (scrolling back stays instant). */
const PAGES_BEHIND = 1;
const PRELOAD_CONCURRENCY = 3;
/** The page crossing this viewport line (from the top) is the current page. */
const CURRENT_PAGE_LINE = 0.45;
const ANCHOR_TOLERANCE_PX = 1;
/** Zoomed or fractional screens stop short of the exact bottom. */
const BOTTOM_TOLERANCE_PX = 2;

/** What is at the current page line: a page (or the footer) and how far into it. */
interface Anchor {
  element: HTMLElement;
  fraction: number;
  /** Width of the page column it was taken at. */
  width: number;
  /** Where the line was (px) and how big the viewport. */
  line: number;
  viewWidth: number;
  viewHeight: number;
  /** Some page was wider than the column, so its size followed the viewport's. */
  wide: boolean;
}

interface CascadeReaderProps {
  ref?: Ref<ReaderViewHandle>;
  pages: readonly string[];
  widthMode: CascadeWidthMode;
  /** A webtoon by its genres. */
  vertical: boolean;
  initialPage: number;
  /** Lower-priority URLs to warm up (e.g. first pages of the next chapter). */
  extraPreloadUrls: readonly string[];
  onPageChange: (index: number) => void;
  onToggleChrome: () => void;
  /** Going forward with nothing left to scroll: a tap or a key, never the scroll itself. */
  onPastEnd: () => void;
  /** Rendered after the last page (end-of-chapter panel). */
  footer: ReactNode;
}

function hasWidePage(pages: readonly (HTMLElement | null)[], columnWidth: number): boolean {
  return pages.some((page) => page !== null && page.offsetWidth > columnWidth);
}

/**
 * Continuous vertical (webtoon) reader on window scroll. Pages touch each other, and
 * only a bounded window around the current page holds decoded images (tablet RAM).
 */
export function CascadeReader({
  ref,
  pages,
  widthMode,
  vertical,
  initialPage,
  extraPreloadUrls,
  onPageChange,
  onToggleChrome,
  onPastEnd,
  footer,
}: CascadeReaderProps) {
  const maxWidth = useCascadeMaxWidthCss(widthMode);
  const tapZones = useReaderSettings((state) => state.tapZones);
  const preloadAhead = useReaderSettings((state) => state.preloadAhead);
  const pageTransitions = useReaderSettings((state) => state.pageTransitions);
  const cascadeGap = useReaderSettings((state) => state.cascadeGap);

  const [initialIndex] = useState(() => Math.min(Math.max(initialPage, 0), Math.max(pages.length - 1, 0)));
  const [currentPage, setCurrentPage] = useState(initialIndex);

  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  // Measured sizes survive image release, so placeholders keep their exact height.
  // The ref is the synchronous copy used for DOM compensation; state drives rendering.
  const sizesRef = useRef(new Map<number, ImageSize>());
  const [sizes, setSizes] = useState<ReadonlyMap<number, ImageSize>>(() => new Map());

  const registerPage = useCallback((index: number, element: HTMLDivElement | null) => {
    pageRefs.current[index] = element;
  }, []);
  const strip = useMemo(() => vertical || isStrip(sizes.values()), [vertical, sizes]);
  const widthModeRef = useRef(widthMode);
  const verticalRef = useRef(vertical);
  const onPageChangeRef = useRef(onPageChange);

  useEffect(() => {
    widthModeRef.current = widthMode;
    onPageChangeRef.current = onPageChange;
  });

  const indexByUrl = useMemo(() => new Map(pages.map((url, index) => [url, index])), [pages]);

  /**
   * Applies a page's real size straight to the DOM and, if that page lies entirely
   * above the viewport, scrolls by the height difference so the visible content stays
   * put. Done by hand because Safari (iPad) has no CSS scroll anchoring.
   */
  const applySize = useCallback(
    (url: string, size: ImageSize) => {
      const index = indexByUrl.get(url);
      if (index === undefined) return; // e.g. next-chapter warm-up URLs
      const previous = sizesRef.current.get(index);
      if (previous?.width === size.width && previous.height === size.height) return;
      sizesRef.current.set(index, size);
      setSizes((current) => new Map(current).set(index, size));

      const element = pageRefs.current[index];
      if (!element) return;
      const before = element.getBoundingClientRect();
      // The same box React is about to render.
      const isWebtoon = verticalRef.current || isStrip(sizesRef.current.values());
      Object.assign(element.style, pageBox(size, widthModeRef.current, isWebtoon));
      const after = element.getBoundingClientRect();
      // 1px tolerance: a page ending exactly at the viewport top reports ~0.4px.
      if (before.bottom <= ANCHOR_TOLERANCE_PX) {
        window.scrollBy(0, after.height - before.height);
      }
    },
    [indexByUrl],
  );

  const windowStart = Math.max(0, currentPage - PAGES_BEHIND);
  const windowEnd = Math.min(pages.length - 1, currentPage + preloadAhead);

  // Priority: current page, then forward, then behind, then extra warm-up URLs.
  const wanted = useMemo(() => {
    const urls: string[] = [];
    for (let index = currentPage; index <= windowEnd; index++) urls.push(pages[index] as string);
    for (let index = currentPage - 1; index >= windowStart; index--) urls.push(pages[index] as string);
    return [...urls, ...extraPreloadUrls];
  }, [pages, currentPage, windowStart, windowEnd, extraPreloadUrls]);

  const { status, retry } = usePreloadedImages(wanted, PRELOAD_CONCURRENCY, applySize);

  // Page heights follow the column width while the scroll stays in px, so turning a tablet
  // would jump elsewhere. What is at the line is remembered before that, and put back.
  const columnRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<Anchor | null>(null);

  const restoreAnchor = useCallback((line: number = window.innerHeight * CURRENT_PAGE_LINE) => {
    const anchor = anchorRef.current;
    const column = columnRef.current;
    if (!anchor || !column) return;
    const rect = anchor.element.getBoundingClientRect();
    const delta = rect.top + anchor.fraction * rect.height - line;
    anchor.width = column.clientWidth;
    anchor.line = line;
    anchor.viewWidth = document.documentElement.clientWidth;
    anchor.viewHeight = document.documentElement.clientHeight;
    if (Math.abs(delta) > ANCHOR_TOLERANCE_PX) window.scrollBy(0, delta);
  }, []);

  const rememberAnchor = useCallback(() => {
    const width = columnRef.current?.clientWidth ?? 0;
    // The layout has already changed: the old anchor is still to be restored.
    if (anchorRef.current && anchorRef.current.width !== width) return;
    const elements = [...pageRefs.current.slice(0, pages.length), footerRef.current].filter(
      (element) => element !== null && element !== undefined,
    );
    const line = window.innerHeight * CURRENT_PAGE_LINE;
    // Last element starting above the line.
    let low = 0;
    let high = elements.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if ((elements[middle] as HTMLElement).getBoundingClientRect().top <= line) low = middle;
      else high = middle - 1;
    }
    const element = elements[low];
    if (!element) return;
    const rect = element.getBoundingClientRect();
    if (rect.height <= 0) return;
    anchorRef.current = {
      element,
      fraction: (line - rect.top) / rect.height,
      width,
      line,
      viewWidth: document.documentElement.clientWidth,
      viewHeight: document.documentElement.clientHeight,
      wide: hasWidePage(pageRefs.current, width),
    };
  }, [pages.length]);

  // Initial position: resume at the saved page (layout effect = before first paint).
  useLayoutEffect(() => {
    const target = pageRefs.current[initialIndex];
    if (initialIndex > 0 && target) {
      target.scrollIntoView({ block: 'start' });
    } else {
      window.scrollTo(0, 0);
    }
    anchorRef.current = null;
    rememberAnchor();
  }, [initialIndex, rememberAnchor]);

  // Turning out to be a strip shrinks the pages already widened. Must run before the anchor
  // is taken again.
  const wasStrip = useRef(strip);
  useLayoutEffect(() => {
    verticalRef.current = vertical;
    if (strip && !wasStrip.current) {
      // React may not have rendered a widened box yet, and would then leave applySize's write.
      for (const [index, size] of sizesRef.current) {
        const element = pageRefs.current[index];
        if (element) Object.assign(element.style, pageBox(size, widthModeRef.current, true));
      }
      restoreAnchor();
    }
    wasStrip.current = strip;
  }, [strip, vertical, restoreAnchor]);

  // Real page sizes move what is at the line without any scroll.
  useLayoutEffect(() => {
    rememberAnchor();
  }, [sizes, rememberAnchor]);

  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        rememberAnchor();
      });
    };
    // A widened page follows the viewport, even if the column does not. Only when its size
    // really changes: mobile bars resize the window during a scroll, which must not be fought.
    const onResize = () => {
      const anchor = anchorRef.current;
      const width = columnRef.current?.clientWidth;
      if (!anchor || width !== anchor.width) return; // The observer's case.
      const { clientWidth, clientHeight } = document.documentElement;
      if (clientWidth === anchor.viewWidth && clientHeight === anchor.viewHeight) return;
      if (!anchor.wide && !hasWidePage(pageRefs.current, width)) return;
      restoreAnchor(anchor.line);
      rememberAnchor();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    // Runs between layout and paint. Height-only changes leave the column as it is.
    const observer = new ResizeObserver(() => {
      if (anchorRef.current && anchorRef.current.width !== columnRef.current?.clientWidth) restoreAnchor();
    });
    if (columnRef.current) observer.observe(columnRef.current);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [rememberAnchor, restoreAnchor]);

  // A width setting changes every page height, not always the column's.
  const isFirstLayout = useRef(true);
  useLayoutEffect(() => {
    if (isFirstLayout.current) {
      isFirstLayout.current = false;
      return;
    }
    restoreAnchor();
  }, [widthMode, maxWidth, restoreAnchor]);

  // Current page = the page crossing the CURRENT_PAGE_LINE of the viewport. The footer
  // counts as the last page: after a jump to the end (End key, scrollbar) the line lands
  // inside the end panel and the last page would otherwise never become current.
  useEffect(() => {
    const lastIndex = pages.length - 1;
    const topMargin = -CURRENT_PAGE_LINE * 100;
    const bottomMargin = -(1 - CURRENT_PAGE_LINE) * 100;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          if (entry.target === footerRef.current) {
            setCurrentPage(lastIndex);
            continue;
          }
          const index = Number((entry.target as HTMLElement).dataset.pageIndex);
          if (Number.isInteger(index)) setCurrentPage(index);
        }
      },
      { rootMargin: `${topMargin}% 0px ${bottomMargin}% 0px` },
    );
    for (const element of pageRefs.current) {
      if (element) observer.observe(element);
    }
    if (footerRef.current) observer.observe(footerRef.current);
    return () => observer.disconnect();
  }, [pages.length]);

  useEffect(() => {
    onPageChangeRef.current(currentPage);
  }, [currentPage]);

  const step = (delta: StepDelta, held = false) => {
    const left = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
    if (delta > 0 && left <= BOTTOM_TOLERANCE_PX) {
      if (!held) onPastEnd();
      return;
    }
    scrollByScreen(delta, pageTransitions);
  };

  // No dependencies: `step` calls what the last render was given.
  useImperativeHandle(
    ref,
    () => ({
      step: (delta, options) => step(delta, options?.held),
      goToPage: (index) => {
        const target = pageRefs.current[Math.min(Math.max(index, 0), pages.length - 1)];
        target?.scrollIntoView({ block: 'start' });
      },
    }),
  );

  // Tap zones (thirds): sides scroll a screen back / forward, middle = controls.
  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (isControlTarget(event.target)) return;
    const action = resolveTapZone(event.clientX, window.innerWidth, tapZones, false);
    if (action === 'menu') onToggleChrome();
    else step(action === 'next' ? 1 : -1);
  };

  return (
    <div onClick={handleClick}>
      {/* Measures the width a spread can take; not around the footer, which it would contain. */}
      <div className="@container">
        <div ref={columnRef} className="mx-auto flex flex-col" style={{ maxWidth, gap: cascadeGap > 0 ? `${cascadeGap}px` : undefined }}>
          {pages.map((url, index) => (
            <CascadePage
              key={url}
              index={index}
              url={url}
              size={sizes.get(index)}
              widthMode={widthMode}
              strip={strip}
              inWindow={index >= windowStart && index <= windowEnd}
              status={status.get(url)}
              registerPage={registerPage}
              onRetry={retry}
            />
          ))}
        </div>
      </div>
      <div ref={footerRef}>{footer}</div>
    </div>
  );
}
