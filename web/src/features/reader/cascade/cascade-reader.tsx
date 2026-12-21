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
import { useReaderSettings } from '../reader-settings';
import { scrollByScreen } from '../scroll';
import { usePreloadedImages } from '../use-preloaded-images';
import { CascadePage } from './cascade-page';

/** Decoded pages kept behind the current one (scrolling back stays instant). */
const PAGES_BEHIND = 1;
const PRELOAD_CONCURRENCY = 3;
/** The page crossing this viewport line (from the top) is the current page. */
const CURRENT_PAGE_LINE = 0.45;
const ANCHOR_TOLERANCE_PX = 1;

export interface CascadeReaderHandle {
  /**
   * Jumps straight to a page. Use instead of native Home/End or scrollbar jumps, whose
   * target is computed from estimated heights and drifts as real sizes arrive.
   */
  goToPage: (index: number) => void;
}

interface CascadeReaderProps {
  ref?: Ref<CascadeReaderHandle>;
  pages: readonly string[];
  initialPage: number;
  /** Lower-priority URLs to warm up (e.g. first pages of the next chapter). */
  extraPreloadUrls: readonly string[];
  onPageChange: (index: number) => void;
  onToggleChrome: () => void;
  /** Rendered after the last page (end-of-chapter panel). */
  footer: ReactNode;
}

/**
 * Continuous vertical (webtoon) reader on window scroll. Pages touch each other, and
 * only a bounded window around the current page holds decoded images (tablet RAM).
 */
export function CascadeReader({
  ref,
  pages,
  initialPage,
  extraPreloadUrls,
  onPageChange,
  onToggleChrome,
  footer,
}: CascadeReaderProps) {
  const widthMode = useReaderSettings((state) => state.cascadeWidthMode);
  const maxWidth = useReaderSettings((state) => state.cascadeMaxWidth);
  const preloadAhead = useReaderSettings((state) => state.preloadAhead);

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
  const widthModeRef = useRef(widthMode);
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
      element.style.aspectRatio = `${size.width} / ${size.height}`;
      if (widthModeRef.current === 'original') element.style.width = `${size.width}px`;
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

  // Initial position: resume at the saved page (layout effect = before first paint).
  useLayoutEffect(() => {
    const target = pageRefs.current[initialIndex];
    if (initialIndex > 0 && target) {
      target.scrollIntoView({ block: 'start' });
    } else {
      window.scrollTo(0, 0);
    }
  }, [initialIndex]);

  // Keep the current page in view when a width setting changes every page height.
  const isFirstLayout = useRef(true);
  const currentPageRef = useRef(currentPage);
  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);
  useLayoutEffect(() => {
    if (isFirstLayout.current) {
      isFirstLayout.current = false;
      return;
    }
    pageRefs.current[currentPageRef.current]?.scrollIntoView({ block: 'start' });
  }, [widthMode, maxWidth]);

  // Current page = the page crossing the CURRENT_PAGE_LINE of the viewport. The footer
  // counts as the last page: after a jump to the end (End key, scrollbar) the line lands
  // inside the end panel and the last page would otherwise never become current.
  const footerRef = useRef<HTMLDivElement>(null);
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

  useImperativeHandle(
    ref,
    () => ({
      goToPage: (index) => {
        const target = pageRefs.current[Math.min(Math.max(index, 0), pages.length - 1)];
        target?.scrollIntoView({ block: 'start' });
      },
    }),
    [pages.length],
  );

  // Tap zones: top 30% = previous screen, bottom 30% = next screen, middle = controls.
  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button, a')) return;
    const position = event.clientY / window.innerHeight;
    if (position < 0.3) scrollByScreen(-1);
    else if (position > 0.7) scrollByScreen(1);
    else onToggleChrome();
  };

  return (
    <div onClick={handleClick}>
      <div className="mx-auto" style={{ maxWidth: widthMode === 'max-width' ? `${maxWidth}px` : undefined }}>
        {pages.map((url, index) => (
          <CascadePage
            key={url}
            index={index}
            url={url}
            size={sizes.get(index)}
            widthMode={widthMode}
            inWindow={index >= windowStart && index <= windowEnd}
            status={status.get(url)}
            registerPage={registerPage}
            onRetry={retry}
          />
        ))}
      </div>
      <div ref={footerRef}>{footer}</div>
    </div>
  );
}
