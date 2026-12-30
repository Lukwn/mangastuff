import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useNavigate } from 'react-router';
import { NOTICE_ACTION_CLASS, Notice } from '../../components/notice';
import type { ChapterListItemFragment, MangaDetailFragment } from '../../graphql/generated/graphql';
import { CastDialog } from '../cast/cast-dialog';
import { EndingWarmup } from '../ending/ending-warmup';
import { isSeriesFinished } from '../ending/series-ending';
import { IssueEdge } from '../issue/issue-edge';
import { useBackToIssue } from '../issue/issue-nav';
import { type IssueChapterItem, type LibraryIssue, patchIssueChapter } from '../issue/issue-queries';
import { type IssuePlace, entryOf, placeIn } from '../issue/weekly-issue';
import type { LibraryManga } from '../library/library-utils';
import { copiesOf } from '../manga/chapter-copies';
import { CascadeReader } from './cascade/cascade-reader';
import { ChapterEndPanel } from './chapter-end-panel';
import type { Point } from './clipping/clip-area';
import { ClipOverlay, type Cut } from './clipping/clip-overlay';
import { useClipSession } from './clipping/clip-store';
import { collectPages } from './clipping/collect-pages';
import { cropCanvas } from './clipping/cut-image';
import { flyTo } from './clipping/fly-to';
import { useLongPress } from './clipping/use-long-press';
import { toggleFullscreen } from './fullscreen';
import { PagedReader } from './paged/paged-reader';
import { ReaderChrome } from './reader-chrome';
import type { EndingLocationState, IssueLocationState, ReaderLocationState } from './reader-location';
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
import { isVertical } from './tome-utils';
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

/** Reading inside «El número de la semana». */
export interface ReaderIssue {
  state: IssueLocationState;
  /** Null while the issue is loading. */
  at: { issue: LibraryIssue; place: IssuePlace<LibraryManga, IssueChapterItem> } | null;
}

interface ReaderSessionProps {
  mangaId: number;
  mangaTitle: string;
  /** Undefined while loading: only the end of the series and the cascade need it. */
  manga: MangaDetailFragment | undefined;
  chapter: ChapterListItemFragment;
  pages: readonly string[];
  adjacent: AdjacentChapters;
  chapters: readonly ChapterListItemFragment[];
  /** Open at the last page (coming back from the start of the next chapter). */
  startAtEnd: boolean;
  /** Open at this page only to look at it (from a clipping). */
  visitPage: number | undefined;
  issue?: ReaderIssue | undefined;
}

/** One chapter being read. Mounted with key=chapterId, so all state resets per chapter. */
export function ReaderSession({
  mangaId,
  mangaTitle,
  manga,
  chapter,
  pages,
  adjacent,
  chapters,
  startAtEnd,
  visitPage,
  issue,
}: ReaderSessionProps) {
  const navigate = useNavigate();
  const settings = useMangaSettings(mangaId);
  const setScoped = useReaderSettings((state) => state.setScoped);
  const background = useReaderSettings((state) => state.background);
  const showPageNumber = useReaderSettings((state) => state.showPageNumber);
  const dimOverlay = useReaderSettings((state) => state.dimOverlay);

  const [visiting] = useState(visitPage !== undefined);
  const [initialPage] = useState(() => {
    const lastPage = Math.max(pages.length - 1, 0);
    // The chapter may have fewer pages than when it was cut.
    if (visitPage !== undefined) return Math.min(Math.max(visitPage, 0), lastPage);
    return startAtEnd ? lastPage : chapter.isRead ? 0 : chapter.lastPageRead;
  });
  // Last visible page drives progress; the first one only the indicator (double page).
  const [visible, setVisible] = useState({ first: initialPage, last: initialPage });
  const currentPage = visible.last;
  const handlePageChange = useCallback((last: number, first: number = last) => {
    setVisible((current) => (current.first === first && current.last === last ? current : { first, last }));
  }, []);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [castOpen, setCastOpen] = useState(false);
  // Also pinned under the cast: a hidden bar would hide the cursor over the dialog.
  const chrome = useAutoHide(settingsOpen || castOpen);
  const openCast = manga
    ? () => {
        setSettingsOpen(false);
        setCastOpen(true);
      }
    : undefined;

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

  // Undefined until the chapter list arrives.
  const unreadCopies = useMemo(
    () =>
      chapters.length === 0
        ? undefined
        : copiesOf(chapters, chapter)
            .filter((copy) => !copy.isRead)
            .map((copy) => copy.id),
    [chapters, chapter],
  );

  useReaderProgress({
    mangaId,
    chapterId: chapter.id,
    pageCount: pages.length,
    currentPage,
    initialLastPageRead: chapter.lastPageRead,
    initiallyRead: chapter.isRead,
    visiting,
    unreadCopies,
  });

  const queryClient = useQueryClient();

  // The issue's list may lag behind: what has just been finished counts as read at once.
  const readInIssue = issue?.at != null && pages.length > 0 && currentPage >= pages.length - 1;
  useEffect(() => {
    if (readInIssue) patchIssueChapter(queryClient, chapter.id, { isRead: true });
  }, [readInIssue, queryClient, chapter.id]);

  const clips = useClipSession();
  /** Cutting a clipping; `press` is where the long press that started it was. */
  const [clipping, setClipping] = useState<{ press: Point | null } | null>(null);
  const startClipping = (press: Point | null = null) => {
    if (collectPages().length === 0) return;
    setSettingsOpen(false);
    setClipping({ press });
  };
  useLongPress(startClipping);

  const saveClip = ({ index, image, area, rect }: Cut) => {
    setClipping(null);
    chrome.show();
    const canvas = cropCanvas(image, area);
    flyTo(canvas, rect, document.querySelector('[data-cut-button]'));
    clips.save(
      queryClient,
      {
        mangaId,
        mangaTitle,
        chapterId: chapter.id,
        chapterName: chapter.name,
        page: index,
        pageCount: pages.length,
        area,
      },
      canvas,
    );
  };

  const paged = view.mode !== 'cascade';

  // Near the end: resolve the next chapter's page list and decode its first pages, so
  // "next chapter" is instant. Paged modes do the same backwards on the first page.
  const nearEnd = pages.length > 0 && currentPage >= pages.length - NEXT_CHAPTER_PREFETCH_THRESHOLD;
  const nearStart = paged && visible.first < PREVIOUS_CHAPTER_PREFETCH_THRESHOLD;
  // After the last chapter of a series in the issue comes the first of the next one.
  const nextSeries = issue?.at?.place.nextSeries;
  const followingId = adjacent.next?.id ?? (nextSeries && entryOf(nextSeries).id);
  const nextPages = useQuery({
    ...chapterPagesQueryOptions(followingId ?? -1),
    enabled: nearEnd && followingId !== undefined,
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
      // A chapter outside the issue leaves it.
      const stays = issue?.at && placeIn(issue.at.issue, target.id) ? issue.state : undefined;
      const state: ReaderLocationState | undefined = atEnd ? { startAt: 'end', ...stays } : stays;
      void navigate(`/manga/${mangaId}/chapter/${target.id}`, { replace: true, state });
    },
    [navigate, mangaId, issue],
  );

  // A visit to look at a page does not finish anything that had not been read.
  const finished =
    !issue &&
    !adjacent.next &&
    (!visiting || chapter.isRead) &&
    manga !== undefined &&
    isSeriesFinished(manga, chapters, chapter.id);
  const finishing = useRef(false);
  const openEnding = async () => {
    if (finishing.current) return;
    finishing.current = true;
    // In cascade the end panel can be tapped before the last page counts as reached.
    flushSync(() => handlePageChange(pages.length - 1));
    // Going back from the closing page returns to the last page, not to the start.
    const back: ReaderLocationState = { startAt: 'end' };
    await navigate(`/manga/${mangaId}/chapter/${chapter.id}`, { replace: true, state: back });
    const state: EndingLocationState = { justRead: chapter.id };
    await navigate(`/manga/${mangaId}/fin`, { state });
  };

  // In the issue: past the last chapter of a series, on to the next title page or the closing one.
  const onwards =
    issue?.at && !adjacent.next ? (nextSeries ? `/numero/${nextSeries.manga.id}` : '/numero/fin') : undefined;
  const leaving = useRef(false);
  const goOn = () => {
    if (!onwards || leaving.current) return;
    leaving.current = true;
    flushSync(() => handlePageChange(pages.length - 1));
    void navigate(onwards, { replace: true, state: issue?.state });
  };
  const backToIssue = useBackToIssue(issue?.state.over === true);
  // Going past the end panel: out of the chapters of this manga, or on to the next one.
  const onFinish = onwards ? goOn : finished ? () => void openEnding() : undefined;
  const onPastEnd = () => {
    if (adjacent.next) goToChapter(adjacent.next);
  };

  // Cascade reads top to bottom: only paged modes follow the reading direction.
  const rtl = paged && settings.direction === 'rtl';
  const viewRef = useRef<ReaderViewHandle>(null);
  useReaderKeyboard({
    left: (held) => viewRef.current?.step(sideToDelta('left', rtl), { held }),
    right: (held) => viewRef.current?.step(sideToDelta('right', rtl), { held }),
    next: (held) => viewRef.current?.step(1, { scrollFirst: true, held }),
    previous: (held) => viewRef.current?.step(-1, { scrollFirst: true, held }),
    first: () => viewRef.current?.goToPage(0),
    last: () => viewRef.current?.goToPage(pages.length - 1),
    toggleFullscreen,
    cycleMode: () => setScoped('manga', mangaId, 'mode', nextReadingMode(mode)),
    cut: () => startClipping(),
    cast: () => openCast?.(),
    escape: () => {
      if (settingsOpen) setSettingsOpen(false);
      else if (issue) backToIssue();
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
      ending={finished ? { mangaTitle, open: () => void openEnding() } : undefined}
      issue={issue && { ...issue, onwards, goOn, back: backToIssue }}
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
        onCut={() => startClipping()}
        onCast={openCast}
        clipCount={clips.count}
        onSeek={(index) => {
          chrome.show();
          viewRef.current?.goToPage(index);
        }}
        onSelectChapter={(target) => goToChapter(target)}
        onInteract={chrome.show}
        onBack={issue ? backToIssue : undefined}
        linkState={issue?.at ? issue.state : undefined}
        edge={
          issue?.at && (
            <IssueEdge
              issue={issue.at.issue}
              current={{ chapterId: chapter.id, page: currentPage, pageCount: pages.length }}
              state={issue.state}
              replace
            />
          )
        }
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
          trimMargins={settings.trimMargins}
          zoomWide={settings.zoomWide}
          extraPreloadUrls={extraPreloadUrls}
          onPageChange={handlePageChange}
          onToggleChrome={toggleChrome}
          onPastEnd={onPastEnd}
          onFinish={onFinish}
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
          vertical={manga !== undefined && isVertical(manga.genre)}
          initialPage={view.startPage}
          extraPreloadUrls={extraPreloadUrls}
          onPageChange={handlePageChange}
          onToggleChrome={toggleChrome}
          onPastEnd={() => (onFinish ?? onPastEnd)()}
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
          className="pointer-events-none title fixed right-0 bottom-0 z-10 bg-ground px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-xl tabular-nums text-fg"
        >
          {floatingPageLabel}
        </span>
      )}
      {finished && nearEnd && manga && <EndingWarmup manga={manga} />}
      {castOpen && manga && <CastDialog manga={manga} onClose={() => setCastOpen(false)} />}
      {clipping && <ClipOverlay press={clipping.press} onClose={() => setClipping(null)} onSave={saveClip} />}
      {clips.failed.length > 0 ? (
        <Notice text="No se pudo guardar el recorte" onClose={clips.dismiss}>
          <button type="button" onClick={clips.retry} className={NOTICE_ACTION_CLASS}>
            Reintentar
          </button>
        </Notice>
      ) : (
        clips.saved && (
          <Notice text="Guardado en Recortes">
            <Link to="/clips" onClick={clips.dismiss} className={NOTICE_ACTION_CLASS}>
              Ver
            </Link>
          </Notice>
        )
      )}
      {modeToast && (
        <p
          key={modeToast.id}
          role="status"
          className="pointer-events-none title fixed top-1/2 left-1/2 z-30 -translate-1/2 bg-ground px-7 py-5 text-center text-6xl text-fg"
        >
          {READING_MODE_LABELS[modeToast.mode]}
        </p>
      )}
    </div>
  );
}
