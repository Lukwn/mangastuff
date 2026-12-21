import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import { CascadeReader } from './cascade/cascade-reader';
import { ChapterEndPanel } from './chapter-end-panel';
import { toggleFullscreen } from './fullscreen';
import { SinglePageReader } from './paged/single-page-reader';
import { ReaderChrome } from './reader-chrome';
import { type AdjacentChapters, chapterPagesQueryOptions } from './reader-queries';
import {
  READING_MODE_LABELS,
  type ReadingMode,
  nextReadingMode,
  useMangaReaderConfig,
  useReaderSettings,
} from './reader-settings';
import { type ReaderViewHandle, sideToDelta } from './reader-view';
import { useAutoHide } from './use-auto-hide';
import { useReaderKeyboard } from './use-reader-keyboard';
import { useReaderProgress } from './use-reader-progress';

/** Pages before the end at which the next chapter starts warming up. */
const NEXT_CHAPTER_PREFETCH_THRESHOLD = 3;
/** First pages of the next chapter decoded in advance. */
const NEXT_CHAPTER_WARM_PAGES = 2;
const MODE_TOAST_MS = 1200;
const NO_URLS: readonly string[] = [];

interface ReaderSessionProps {
  mangaId: number;
  mangaTitle: string;
  chapter: ChapterListItemFragment;
  pages: readonly string[];
  adjacent: AdjacentChapters;
}

/** One chapter being read. Mounted with key=chapterId, so all state resets per chapter. */
export function ReaderSession({ mangaId, mangaTitle, chapter, pages, adjacent }: ReaderSessionProps) {
  const navigate = useNavigate();
  const { mode, direction } = useMangaReaderConfig(mangaId);
  const setMangaMode = useReaderSettings((state) => state.setMangaMode);

  const [initialPage] = useState(() => (chapter.isRead ? 0 : chapter.lastPageRead));
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const chrome = useAutoHide(settingsOpen);

  // A mode change remounts the view at the page being read (state adjusted during render).
  const [view, setView] = useState<{ mode: ReadingMode; startPage: number }>({ mode, startPage: initialPage });
  const [modeToast, setModeToast] = useState<{ mode: ReadingMode; id: number } | null>(null);
  if (view.mode !== mode) {
    setView({ mode, startPage: currentPage });
    setModeToast({ mode, id: (modeToast?.id ?? 0) + 1 });
  }
  useEffect(() => {
    if (!modeToast) return;
    const id = window.setTimeout(() => setModeToast(null), MODE_TOAST_MS);
    return () => window.clearTimeout(id);
  }, [modeToast]);

  useReaderProgress({
    mangaId,
    chapterId: chapter.id,
    pageCount: pages.length,
    currentPage,
    initialLastPageRead: chapter.lastPageRead,
    initiallyRead: chapter.isRead,
  });

  // Near the end: resolve the next chapter's page list and decode its first pages,
  // so "next chapter" is instant.
  const nearEnd = pages.length > 0 && currentPage >= pages.length - NEXT_CHAPTER_PREFETCH_THRESHOLD;
  const nextPages = useQuery({
    ...chapterPagesQueryOptions(adjacent.next?.id ?? -1),
    enabled: nearEnd && adjacent.next !== undefined,
  });
  const extraPreloadUrls = useMemo(
    () => (nearEnd && nextPages.data ? nextPages.data.slice(0, NEXT_CHAPTER_WARM_PAGES) : NO_URLS),
    [nearEnd, nextPages.data],
  );

  // Cascade reads top to bottom: only paged modes follow the reading direction.
  const rtl = view.mode !== 'cascade' && direction === 'rtl';
  const viewRef = useRef<ReaderViewHandle>(null);
  useReaderKeyboard({
    left: () => viewRef.current?.step(sideToDelta('left', rtl)),
    right: () => viewRef.current?.step(sideToDelta('right', rtl)),
    next: () => viewRef.current?.step(1, { scrollFirst: true }),
    previous: () => viewRef.current?.step(-1, { scrollFirst: true }),
    first: () => viewRef.current?.goToPage(0),
    last: () => viewRef.current?.goToPage(pages.length - 1),
    toggleFullscreen,
    cycleMode: () => setMangaMode(mangaId, nextReadingMode(mode)),
  });

  // We position the page ourselves; disable browser scroll restoration and anchoring.
  useEffect(() => {
    const root = document.documentElement;
    const previousRestoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    root.style.overflowAnchor = 'none';
    return () => {
      history.scrollRestoration = previousRestoration;
      root.style.overflowAnchor = '';
    };
  }, []);

  const toggleChrome = () => {
    if (settingsOpen) setSettingsOpen(false);
    else chrome.toggle();
  };
  const endPanel = <ChapterEndPanel mangaId={mangaId} chapterName={chapter.name} next={adjacent.next} />;

  return (
    <div className={chrome.visible ? '' : 'cursor-none'}>
      <ReaderChrome
        visible={chrome.visible}
        mangaId={mangaId}
        mangaTitle={mangaTitle}
        chapterName={chapter.name}
        currentPage={currentPage}
        pageCount={pages.length}
        previous={adjacent.previous}
        next={adjacent.next}
        rtl={rtl}
        settingsOpen={settingsOpen}
        onToggleSettings={() => setSettingsOpen((open) => !open)}
      />
      {pages.length === 0 ? (
        <p className="flex min-h-dvh items-center justify-center text-sm text-neutral-500">
          Este capítulo no tiene páginas.
        </p>
      ) : view.mode === 'single' ? (
        <SinglePageReader
          key="single"
          ref={viewRef}
          pages={pages}
          initialPage={view.startPage}
          rtl={rtl}
          extraPreloadUrls={extraPreloadUrls}
          onPageChange={setCurrentPage}
          onToggleChrome={toggleChrome}
          onPastEnd={() => {
            if (adjacent.next) void navigate(`/manga/${mangaId}/chapter/${adjacent.next.id}`, { replace: true });
          }}
          endPanel={endPanel}
        />
      ) : (
        <CascadeReader
          key="cascade"
          ref={viewRef}
          pages={pages}
          initialPage={view.startPage}
          extraPreloadUrls={extraPreloadUrls}
          onPageChange={setCurrentPage}
          onToggleChrome={toggleChrome}
          footer={endPanel}
        />
      )}
      {modeToast && (
        <p
          key={modeToast.id}
          role="status"
          className="pointer-events-none fixed bottom-24 left-1/2 z-30 -translate-x-1/2 rounded-lg bg-black/80 px-4 py-2 text-sm text-neutral-100"
        >
          {READING_MODE_LABELS[modeToast.mode]}
        </p>
      )}
    </div>
  );
}
