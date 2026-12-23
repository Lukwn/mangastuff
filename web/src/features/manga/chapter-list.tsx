import { type KeyboardEvent, useCallback, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ConfirmButton, FilterInput } from '../../components/controls';
import { EmptyState, ErrorBanner } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { buttonClass, chipClass } from '../../components/styles';
import type { ChapterListItemFragment, MangaDetailFragment } from '../../graphql/generated/graphql';
import { useCan } from '../../lib/permissions';
import {
  type DownloadQueueItem,
  useDeleteDownloadedChapters,
  useDequeueDownloads,
  useDownloadStatus,
  useDownloadStatusSync,
  useEnqueueDownloads,
} from '../downloads/download-queries';
import { ActionButton, ChapterRows, type RowWiring } from './chapter-row';
import { unreadBefore, visibleChapters } from './chapter-utils';
import { type ChapterPatch, useUpdateChapters } from './manga-queries';
import { type MangaView, useMangaPageSettings } from './manga-settings';
import { useVolumeGroups } from './use-volume-groups';
import { VolumeSkeleton, VolumeView } from './volume-panel';

interface ChapterListProps {
  manga: Pick<MangaDetailFragment, 'id' | 'title' | 'meta' | 'genre' | 'thumbnailUrl'>;
  chapters: readonly ChapterListItemFragment[];
  /** Highlighted as the chapter the main button opens. */
  nextChapterId: number | undefined;
}

export function ChapterList({ manga, chapters, nextChapterId }: ChapterListProps) {
  const settings = useMangaPageSettings();
  const volumes = useVolumeGroups(manga, chapters, settings.view === 'volumes');
  const updateChapters = useUpdateChapters(manga.id);
  const canDownload = useCan('DOWNLOAD_CHAPTERS');
  const downloadStatus = useDownloadStatus();
  const enqueue = useEnqueueDownloads();
  const dequeue = useDequeueDownloads();
  const deleteDownloaded = useDeleteDownloadedChapters();

  const [openActions, setOpenActions] = useState<number | null>(null);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [chapterQuery, setChapterQuery] = useState('');

  useDownloadStatusSync(downloadStatus.data);

  const visible = useMemo(() => {
    const base = visibleChapters(chapters, settings.chaptersDescending, settings.hideRead);
    const q = chapterQuery.trim().toLowerCase();
    return q ? base.filter((ch) => ch.name.toLowerCase().includes(q)) : base;
  }, [chapters, settings.chaptersDescending, settings.hideRead, chapterQuery]);
  // Lowest reading position still unread: any chapter after it has unread ones before.
  const firstUnreadOrder = useMemo(
    () =>
      chapters.reduce(
        (lowest, chapter) => (chapter.isRead ? lowest : Math.min(lowest, chapter.sourceOrder)),
        Number.POSITIVE_INFINITY,
      ),
    [chapters],
  );

  const queuedByChapter = useMemo(() => {
    const map = new Map<number, DownloadQueueItem>();
    for (const item of downloadStatus.data?.queue ?? []) {
      map.set(item.chapter.id, item);
    }
    return map;
  }, [downloadStatus.data]);

  const readingOrder = useMemo(
    () => [...chapters].sort((a, b) => a.sourceOrder - b.sourceOrder),
    [chapters],
  );
  const unreadToDownload = useMemo(
    () =>
      readingOrder
        .filter((chapter) => !chapter.isRead && !chapter.isDownloaded && !queuedByChapter.has(chapter.id))
        .map((chapter) => chapter.id),
    [readingOrder, queuedByChapter],
  );
  const allToDownload = useMemo(
    () =>
      readingOrder
        .filter((chapter) => !chapter.isDownloaded && !queuedByChapter.has(chapter.id))
        .map((chapter) => chapter.id),
    [readingOrder, queuedByChapter],
  );
  const downloadedIds = useMemo(
    () => chapters.filter((chapter) => chapter.isDownloaded).map((chapter) => chapter.id),
    [chapters],
  );
  const mangaQueuedCount = useMemo(
    () => chapters.filter((chapter) => queuedByChapter.has(chapter.id)).length,
    [chapters, queuedByChapter],
  );

  const update = useCallback(
    (ids: number[], patch: ChapterPatch) => {
      if (ids.length > 0) updateChapters.mutate({ ids, patch });
      setOpenActions(null);
    },
    [updateChapters],
  );

  const handleToggleActions = useCallback(
    (id: number) => setOpenActions((current) => (current === id ? null : id)),
    [],
  );
  const handleToggleRead = useCallback(
    (chapter: ChapterListItemFragment) =>
      update([chapter.id], chapter.isRead ? { isRead: false, lastPageRead: 0 } : { isRead: true }),
    [update],
  );
  const handleToggleBookmark = useCallback(
    (chapter: ChapterListItemFragment) => update([chapter.id], { isBookmarked: !chapter.isBookmarked }),
    [update],
  );
  const handleMarkPreviousRead = useCallback(
    (chapter: ChapterListItemFragment) => update(unreadBefore(chapters, chapter), { isRead: true }),
    [chapters, update],
  );
  const handleDownloadChapter = useCallback(
    (id: number) => {
      enqueue.mutate([id]);
      setOpenActions(null);
    },
    [enqueue],
  );
  const handleCancelChapter = useCallback(
    (id: number) => {
      dequeue.mutate([id]);
      setOpenActions(null);
    },
    [dequeue],
  );
  const handleDeleteChapter = useCallback(
    (id: number) => {
      deleteDownloaded.mutate([id]);
      setOpenActions(null);
    },
    [deleteDownloaded],
  );

  const enqueueIds = (ids: number[]) => {
    if (ids.length > 0) enqueue.mutate(ids);
    setDownloadMenuOpen(false);
  };

  const downloadError = enqueue.error ?? dequeue.error ?? deleteDownloaded.error;

  const view: MangaView = volumes.groups && settings.view === 'volumes' && !volumes.lapsed ? 'volumes' : 'chapters';
  const listing = view === 'chapters' && !volumes.pending;
  const selectView = (next: MangaView) => {
    settings.setView(next);
    volumes.resume();
  };

  const wiring: RowWiring = {
    mangaId: manga.id,
    nextChapterId,
    queuedByChapter,
    openActions,
    firstUnreadOrder,
    canDownload,
    onToggleActions: handleToggleActions,
    onToggleRead: handleToggleRead,
    onToggleBookmark: handleToggleBookmark,
    onMarkPreviousRead: handleMarkPreviousRead,
    onDownload: handleDownloadChapter,
    onCancelDownload: handleCancelChapter,
    onDeleteDownload: handleDeleteChapter,
  };

  return (
    <section aria-labelledby="chapters-title" className="space-y-6">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <Heading tabbed={volumes.groups !== null} view={view} onView={selectView} />
        <div className="-mx-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          {canDownload && mangaQueuedCount > 0 && (
            <Link to="/downloads" className={`${chipClass(false)} tabular-nums`}>
              En cola: {mangaQueuedCount}
            </Link>
          )}
          {canDownload && chapters.length > 0 && (
            <button
              type="button"
              aria-expanded={downloadMenuOpen}
              onClick={() => setDownloadMenuOpen((open) => !open)}
              className={chipClass(downloadMenuOpen)}
            >
              Descargar
            </button>
          )}
          {listing && (
            <>
              <button
                type="button"
                aria-pressed={settings.hideRead}
                onClick={() => settings.setHideRead(!settings.hideRead)}
                className={chipClass(settings.hideRead)}
              >
                Ocultar leídos
              </button>
              <button
                type="button"
                onClick={settings.toggleChaptersDescending}
                aria-label={settings.chaptersDescending ? 'Más recientes primero' : 'Más antiguos primero'}
                title={settings.chaptersDescending ? 'Más recientes primero' : 'Más antiguos primero'}
                className={chipClass(false)}
              >
                {settings.chaptersDescending ? 'Recientes' : 'Antiguos'}
                <Icon name={settings.chaptersDescending ? 'arrowDown' : 'arrowUp'} className="size-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {listing && chapters.length >= 25 && (
        <FilterInput
          aria-label="Filtrar capítulos"
          placeholder="Filtrar capítulo (ej. 120)"
          value={chapterQuery}
          onChange={(event) => setChapterQuery(event.target.value)}
          className="sm:max-w-xs"
        />
      )}

      {canDownload && downloadMenuOpen && (
        <div className="flex flex-wrap items-center gap-2 bg-surface p-3">
          {unreadToDownload.length > 0 && (
            <>
              <ActionButton disabled={enqueue.isPending} onClick={() => enqueueIds(unreadToDownload)}>
                {`Sin leer (${unreadToDownload.length})`}
              </ActionButton>
              {unreadToDownload.length > 5 && (
                <ActionButton disabled={enqueue.isPending} onClick={() => enqueueIds(unreadToDownload.slice(0, 5))}>
                  Siguientes 5
                </ActionButton>
              )}
              {unreadToDownload.length > 10 && (
                <ActionButton disabled={enqueue.isPending} onClick={() => enqueueIds(unreadToDownload.slice(0, 10))}>
                  Siguientes 10
                </ActionButton>
              )}
            </>
          )}
          {allToDownload.length > 0 && allToDownload.length !== unreadToDownload.length && (
            <ActionButton disabled={enqueue.isPending} onClick={() => enqueueIds(allToDownload)}>
              {`Todos (${allToDownload.length})`}
            </ActionButton>
          )}
          {allToDownload.length === 0 && (
            <span className="px-2 text-[0.8125rem] text-muted">
              Todos los capítulos ya están descargados o en cola.
            </span>
          )}
          {downloadedIds.length > 0 && (
            <span className="ml-auto">
              <ConfirmButton
                question={`¿Borrar ${downloadedIds.length}?`}
                busy={deleteDownloaded.isPending}
                className={buttonClass('danger', 'sm')}
                onConfirm={() => {
                  deleteDownloaded.mutate(downloadedIds);
                  setDownloadMenuOpen(false);
                }}
              >
                {`Borrar descargados (${downloadedIds.length})`}
              </ConfirmButton>
            </span>
          )}
        </div>
      )}

      {updateChapters.isError && (
        <ErrorBanner>No se pudo actualizar el capítulo: {updateChapters.error.message}</ErrorBanner>
      )}
      {downloadError && <ErrorBanner>Error en la descarga: {downloadError.message}</ErrorBanner>}

      <div {...(volumes.groups && { role: 'tabpanel', id: PANEL_ID, 'aria-labelledby': tabId(view) })}>
        {volumes.pending ? (
          <VolumeSkeleton />
        ) : view === 'volumes' && volumes.groups ? (
          <VolumeView
            manga={manga}
            groups={volumes.groups}
            covers={volumes.covers}
            nextChapterId={nextChapterId}
            canDownload={canDownload}
            queuedByChapter={queuedByChapter}
            downloading={enqueue.isPending}
            onMarkRead={(ids) => update(ids, { isRead: true })}
            onDownload={enqueueIds}
            list={(listed) => <ChapterRows chapters={listed} columns={1} wiring={wiring} />}
          />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={chapterQuery.trim() ? 'search' : 'book'}
            title={
              chapters.length === 0
                ? 'Este manga no tiene capítulos'
                : chapterQuery.trim()
                  ? 'No hay capítulos que coincidan con el filtro'
                  : 'Todos los capítulos están leídos'
            }
          />
        ) : (
          <ChapterRows chapters={visible} columns={2} wiring={wiring} />
        )}
      </div>
    </section>
  );
}

const TABS = [
  { id: 'volumes', label: 'Tomos' },
  { id: 'chapters', label: 'Capítulos' },
] as const;

const PANEL_ID = 'chapters-panel';
const tabId = (view: MangaView) => `chapters-tab-${view}`;
/** One height with or without tabs, so that nothing below moves when «Tomos» appears. */
const HEADING = 'flex h-[4.4rem] items-end sm:h-[6.16rem]';

function Heading({ tabbed, view, onView }: { tabbed: boolean; view: MangaView; onView: (view: MangaView) => void }) {
  const tabRefs = useRef(new Map<MangaView, HTMLButtonElement>());

  if (!tabbed) {
    return (
      <div className={HEADING}>
        <h2 id="chapters-title" className="title text-[min(5rem,14.5vw)] sm:text-[min(7rem,14vw)]">
          Capítulos
        </h2>
      </div>
    );
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const index = TABS.findIndex((item) => item.id === view);
    const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: TABS.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const { id } = TABS[(target + TABS.length) % TABS.length]!;
    onView(id);
    tabRefs.current.get(id)?.focus();
  };

  return (
    <>
      <h2 id="chapters-title" className="sr-only">
        Capítulos
      </h2>
      <div
        role="tablist"
        aria-label="Cómo ver los capítulos"
        onKeyDown={onKeyDown}
        className={`${HEADING} gap-x-[0.3em] text-[min(5rem,14.5vw)] whitespace-nowrap sm:text-[min(7rem,14vw)]`}
      >
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            ref={(element) => {
              if (element) tabRefs.current.set(id, element);
            }}
            type="button"
            role="tab"
            id={tabId(id)}
            aria-selected={view === id}
            aria-controls={PANEL_ID}
            tabIndex={view === id ? 0 : -1}
            onClick={() => onView(id)}
            className={`title transition-colors ${view === id ? 'text-fg' : 'text-fg/30 hover:text-obi'}`}
          >
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
