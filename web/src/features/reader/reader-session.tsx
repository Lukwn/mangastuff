import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import { CascadeReader, type CascadeReaderHandle } from './cascade/cascade-reader';
import { ChapterEndPanel } from './chapter-end-panel';
import { toggleFullscreen } from './fullscreen';
import { ReaderChrome } from './reader-chrome';
import { type AdjacentChapters, chapterPagesQueryOptions } from './reader-queries';
import { scrollByScreen } from './scroll';
import { useAutoHide } from './use-auto-hide';
import { useReaderKeyboard } from './use-reader-keyboard';
import { useReaderProgress } from './use-reader-progress';

/** Pages before the end at which the next chapter starts warming up. */
const NEXT_CHAPTER_PREFETCH_THRESHOLD = 3;
/** First pages of the next chapter decoded in advance. */
const NEXT_CHAPTER_WARM_PAGES = 2;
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
  const [initialPage] = useState(() => (chapter.isRead ? 0 : chapter.lastPageRead));
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const chrome = useAutoHide(settingsOpen);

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

  const readerRef = useRef<CascadeReaderHandle>(null);
  useReaderKeyboard({
    next: () => scrollByScreen(1),
    previous: () => scrollByScreen(-1),
    first: () => readerRef.current?.goToPage(0),
    last: () => readerRef.current?.goToPage(pages.length - 1),
    toggleFullscreen,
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
        settingsOpen={settingsOpen}
        onToggleSettings={() => setSettingsOpen((open) => !open)}
      />
      {pages.length === 0 ? (
        <p className="flex min-h-dvh items-center justify-center text-sm text-neutral-500">
          Este capítulo no tiene páginas.
        </p>
      ) : (
        <CascadeReader
          ref={readerRef}
          pages={pages}
          initialPage={initialPage}
          extraPreloadUrls={extraPreloadUrls}
          onPageChange={setCurrentPage}
          onToggleChrome={() => {
            if (settingsOpen) setSettingsOpen(false);
            else chrome.toggle();
          }}
          footer={<ChapterEndPanel mangaId={mangaId} chapterName={chapter.name} next={adjacent.next} />}
        />
      )}
    </div>
  );
}
