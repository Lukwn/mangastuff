import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import { CascadeReader } from './cascade/cascade-reader';
import { ChapterEndPanel } from './chapter-end-panel';
import { toggleFullscreen } from './fullscreen';
import { PagedReader } from './paged/paged-reader';
import { ReaderChrome } from './reader-chrome';
import type { ReaderLocationState } from './reader-location';
import { type AdjacentChapters, chapterPagesQueryOptions } from './reader-queries';
import {
  READER_BACKGROUND_CLASS,
  READING_MODE_LABELS,
  type ReadingMode,
  nextReadingMode,
  useMangaSettings,
  useReaderSettings,
} from './reader-settings';
import { type ReaderViewHandle, sideToDelta } from './reader-view';
import { useAutoHide } from './use-auto-hide';
import { useReaderKeyboard } from './use-reader-keyboard';
import { useReaderProgress } from './use-reader-progress';

/** Pages before the end at which the next chapter starts warming up. */
const NEXT_CHAPTER_PREFETCH_THRESHOLD = 4;
/** First pages of the next chapter decoded in advance. */
const NEXT_CHAPTER_WARM_PAGES = 2;
/** Paged modes: on the first pages, the previous chapter's last page is warmed up. */
const PREVIOUS_CHAPTER_PREFETCH_THRESHOLD = 1;
const MODE_TOAST_MS = 1200;
const NO_URLS: readonly string[] = [];

interface ReaderSessionProps {
  mangaId: number;
  mangaTitle: string;
  chapter: ChapterListItemFragment;
  pages: readonly string[];
  adjacent: AdjacentChapters;
  chapters: readonly ChapterListItemFragment[];
  /** Open at the last page (coming back from the start of the next chapter). */
  startAtEnd: boolean;
}

/** One chapter being read. Mounted with key=chapterId, so all state resets per chapter. */
export function ReaderSession({
  mangaId,
  mangaTitle,
  chapter,
  pages,
  adjacent,
  chapters,
  startAtEnd,
}: ReaderSessionProps) {
  const navigate = useNavigate();
  const settings = useMangaSettings(mangaId);
  const setScoped = useReaderSettings((state) => state.setScoped);
  const background = useReaderSettings((state) => state.background);
  const showPageNumber = useReaderSettings((state) => state.showPageNumber);
  const dimOverlay = useReaderSettings((state) => state.dimOverlay);

  const [initialPage] = useState(() =>
    startAtEnd ? Math.max(pages.length - 1, 0) : chapter.isRead ? 0 : chapter.lastPageRead,
  );
  // Last visible page drives progress; the first one only the indicator (double page).
  const [visible, setVisible] = useState({ first: initialPage, last: initialPage });
  const currentPage = visible.last;
  const handlePageChange = useCallback((last: number, first: number = last) => {
    setVisible((current) => (current.first === first && current.last === last ? current : { first, last }));
  }, []);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const chrome = useAutoHide(settingsOpen);

  // A mode change remounts the view at the page being read (state adjusted during render).
  const mode = settings.mode;
  const [view, setView] = useState<{ mode: ReadingMode; startPage: number }>({ mode, startPage: initialPage });
  const [modeToast, setModeToast] = useState<{ mode: ReadingMode; id: number } | null>(null);
  if (view.mode !== mode) {
    setView({ mode, startPage: visible.first });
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

  const paged = view.mode !== 'cascade';

  // Near the end: resolve the next chapter's page list and decode its first pages, so
  // "next chapter" is instant. Paged modes do the same backwards on the first page.
  const nearEnd = pages.length > 0 && currentPage >= pages.length - NEXT_CHAPTER_PREFETCH_THRESHOLD;
  const nearStart = paged && visible.first < PREVIOUS_CHAPTER_PREFETCH_THRESHOLD;
  const nextPages = useQuery({
    ...chapterPagesQueryOptions(adjacent.next?.id ?? -1),
    enabled: nearEnd && adjacent.next !== undefined,
  });
  const previousPages = useQuery({
    ...chapterPagesQueryOptions(adjacent.previous?.id ?? -1),
    enabled: nearStart && adjacent.previous !== undefined,
  });
  const extraPreloadUrls = useMemo(() => {
    const urls: string[] = [];
    if (nearEnd && nextPages.data) urls.push(...nextPages.data.slice(0, NEXT_CHAPTER_WARM_PAGES));
    if (nearStart && previousPages.data) urls.push(...previousPages.data.slice(-1));
    return urls.length > 0 ? urls : NO_URLS;
  }, [nearEnd, nextPages.data, nearStart, previousPages.data]);

  const goToChapter = useCallback(
    (target: Pick<ChapterListItemFragment, 'id'>, atEnd = false) => {
      const state: ReaderLocationState | undefined = atEnd ? { startAt: 'end' } : undefined;
      void navigate(`/manga/${mangaId}/chapter/${target.id}`, { replace: true, state });
    },
    [navigate, mangaId],
  );

  // Cascade reads top to bottom: only paged modes follow the reading direction.
  const rtl = paged && settings.direction === 'rtl';
  const viewRef = useRef<ReaderViewHandle>(null);
  useReaderKeyboard({
    left: () => viewRef.current?.step(sideToDelta('left', rtl)),
    right: () => viewRef.current?.step(sideToDelta('right', rtl)),
    next: () => viewRef.current?.step(1, { scrollFirst: true }),
    previous: () => viewRef.current?.step(-1, { scrollFirst: true }),
    first: () => viewRef.current?.goToPage(0),
    last: () => viewRef.current?.goToPage(pages.length - 1),
    toggleFullscreen,
    cycleMode: () => setScoped('manga', mangaId, 'mode', nextReadingMode(mode)),
    escape: () => {
      if (settingsOpen) setSettingsOpen(false);
      else void navigate(`/manga/${mangaId}`);
    },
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
  const endPanel = (
    <ChapterEndPanel
      mangaId={mangaId}
      chapter={chapter}
      next={adjacent.next}
      chapters={chapters}
      rtl={rtl}
      paged={paged}
    />
  );
  const floatingPageLabel =
    visible.first !== currentPage ? `${visible.first + 1}-${currentPage + 1} / ${pages.length}` : `${currentPage + 1} / ${pages.length}`;

  return (
    <div className={`min-h-dvh ${READER_BACKGROUND_CLASS[background]} ${chrome.visible ? '' : 'cursor-none'}`}>
      <ReaderChrome
        visible={chrome.visible}
        mangaId={mangaId}
        mangaTitle={mangaTitle}
        chapter={chapter}
        chapters={chapters}
        firstVisiblePage={visible.first}
        currentPage={currentPage}
        pageCount={pages.length}
        previous={adjacent.previous}
        next={adjacent.next}
        rtl={rtl}
        settingsOpen={settingsOpen}
        onToggleSettings={() => setSettingsOpen((open) => !open)}
        onSeek={(index) => {
          chrome.show();
          viewRef.current?.goToPage(index);
        }}
        onSelectChapter={(target) => goToChapter(target)}
        onInteract={chrome.show}
      />
      {pages.length === 0 ? (
        <p className="flex min-h-dvh items-center justify-center text-sm text-muted">
          Este capítulo no tiene páginas.
        </p>
      ) : paged ? (
        <PagedReader
          key={view.mode}
          ref={viewRef}
          pages={pages}
          initialPage={view.startPage}
          double={view.mode === 'double'}
          coverOffset={settings.coverOffset}
          rtl={rtl}
          fitMode={settings.pagedFitMode}
          extraPreloadUrls={extraPreloadUrls}
          onPageChange={handlePageChange}
          onToggleChrome={toggleChrome}
          onPastEnd={() => {
            if (adjacent.next) goToChapter(adjacent.next);
          }}
          onBeforeStart={() => {
            if (adjacent.previous) goToChapter(adjacent.previous, true);
          }}
          endPanel={endPanel}
        />
      ) : (
        <CascadeReader
          key="cascade"
          ref={viewRef}
          pages={pages}
          widthMode={settings.cascadeWidthMode}
          initialPage={view.startPage}
          extraPreloadUrls={extraPreloadUrls}
          onPageChange={handlePageChange}
          onToggleChrome={toggleChrome}
          footer={endPanel}
        />
      )}
      {dimOverlay > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-10 bg-black"
          style={{ opacity: dimOverlay / 100 }}
        />
      )}
      {!chrome.visible && showPageNumber && pages.length > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none fixed right-3 bottom-3 z-10 rounded-full bg-black/75 px-3 py-1 text-xs font-semibold tabular-nums text-soft"
        >
          {floatingPageLabel}
        </span>
      )}
      {modeToast && (
        <p
          key={modeToast.id}
          role="status"
          className="pointer-events-none fixed bottom-24 left-1/2 z-30 -translate-x-1/2 glass rounded-full px-5 py-2.5 text-sm font-semibold text-fg [--glass-tint:rgb(12_12_12/0.62)]"
        >
          {READING_MODE_LABELS[modeToast.mode]}
        </p>
      )}
    </div>
  );
}
