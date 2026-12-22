import { useQuery } from '@tanstack/react-query';
import { memo, useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ConfirmButton, FilterInput } from '../../components/controls';
import { EmptyState, ErrorBanner } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { buttonClass, iconButtonClass } from '../../components/styles';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import {
  type DownloadQueueItem,
  downloadStatusQueryOptions,
  useDeleteDownloadedChapters,
  useDequeueDownloads,
  useDownloadStatusSync,
  useEnqueueDownloads,
} from '../downloads/download-queries';
import { formatUploadDate, unreadBefore, visibleChapters } from './chapter-utils';
import { type ChapterPatch, useUpdateChapters } from './manga-queries';
import { useMangaPageSettings } from './manga-settings';

interface ChapterListProps {
  mangaId: number;
  chapters: readonly ChapterListItemFragment[];
  /** Highlighted as the chapter the main button opens. */
  nextChapterId: number | undefined;
}

export function ChapterList({ mangaId, chapters, nextChapterId }: ChapterListProps) {
  const settings = useMangaPageSettings();
  const updateChapters = useUpdateChapters(mangaId);
  const downloadStatus = useQuery(downloadStatusQueryOptions());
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
  const readCount = useMemo(() => chapters.filter((chapter) => chapter.isRead).length, [chapters]);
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

  const readPercent = chapters.length > 0 ? (readCount / chapters.length) * 100 : 0;

  return (
    <section aria-labelledby="chapters-title" className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto">
          <h2 id="chapters-title" className="text-lg font-bold tracking-tight sm:text-xl">
            {chapters.length} {chapters.length === 1 ? 'capítulo' : 'capítulos'}
          </h2>
          {chapters.length > 0 && (
            <div className="mt-1.5 flex items-center gap-2.5 text-[0.8125rem] text-muted">
              <span className="h-1 w-24 overflow-hidden rounded-full bg-raised" aria-hidden="true">
                <span className="block h-full rounded-full bg-obi" style={{ width: `${readPercent}%` }} />
              </span>
              {readCount} {readCount === 1 ? 'leído' : 'leídos'}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {mangaQueuedCount > 0 && (
            <Link to="/downloads" className={buttonClass('ghost', 'sm', 'tabular-nums')}>
              En cola: {mangaQueuedCount}
              <Icon name="right" className="size-4" />
            </Link>
          )}
          {chapters.length > 0 && (
            <button
              type="button"
              aria-expanded={downloadMenuOpen}
              onClick={() => setDownloadMenuOpen((open) => !open)}
              className={buttonClass('secondary', 'sm', downloadMenuOpen ? 'bg-hover text-fg' : '')}
            >
              <Icon name="download" className="size-4" />
              Descargar
            </button>
          )}
          <button
            type="button"
            aria-pressed={settings.hideRead}
            onClick={() => settings.setHideRead(!settings.hideRead)}
            className={buttonClass('secondary', 'sm', settings.hideRead ? 'bg-fg text-ground hover:bg-white hover:text-ground' : '')}
          >
            <Icon name="eyeOff" className="size-4" />
            Ocultar leídos
          </button>
          <button
            type="button"
            onClick={settings.toggleChaptersDescending}
            aria-label={settings.chaptersDescending ? 'Más recientes primero' : 'Más antiguos primero'}
            title={settings.chaptersDescending ? 'Más recientes primero' : 'Más antiguos primero'}
            className={buttonClass('secondary', 'sm')}
          >
            <Icon name={settings.chaptersDescending ? 'arrowDown' : 'arrowUp'} className="size-4" />
            {settings.chaptersDescending ? 'Recientes' : 'Antiguos'}
          </button>
        </div>
      </div>

      {chapters.length >= 25 && (
        <FilterInput
          aria-label="Filtrar capítulos"
          placeholder="Filtrar capítulo (ej. 120)"
          value={chapterQuery}
          onChange={(event) => setChapterQuery(event.target.value)}
          className="sm:max-w-xs"
        />
      )}

      {downloadMenuOpen && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-surface p-3">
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

      {visible.length === 0 ? (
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
        <ul className="-mx-3 sm:mx-0 sm:rounded-2xl sm:bg-surface sm:p-2">
          {visible.map((chapter) => {
            const queueItem = queuedByChapter.get(chapter.id);
            return (
              <ChapterRow
                key={chapter.id}
                mangaId={mangaId}
                chapter={chapter}
                isNext={chapter.id === nextChapterId}
                queueItem={queueItem}
                actionsOpen={openActions === chapter.id}
                onToggleActions={handleToggleActions}
                onToggleRead={handleToggleRead}
                onToggleBookmark={handleToggleBookmark}
                onMarkPreviousRead={handleMarkPreviousRead}
                hasUnreadBefore={firstUnreadOrder < chapter.sourceOrder}
                onDownload={handleDownloadChapter}
                onCancelDownload={handleCancelChapter}
                onDeleteDownload={handleDeleteChapter}
              />
            );
          })}
        </ul>
      )}
    </section>
  );
}

interface ChapterRowProps {
  mangaId: number;
  chapter: ChapterListItemFragment;
  isNext: boolean;
  queueItem: DownloadQueueItem | undefined;
  actionsOpen: boolean;
  hasUnreadBefore: boolean;
  onToggleActions: (id: number) => void;
  onToggleRead: (chapter: ChapterListItemFragment) => void;
  onToggleBookmark: (chapter: ChapterListItemFragment) => void;
  onMarkPreviousRead: (chapter: ChapterListItemFragment) => void;
  onDownload: (id: number) => void;
  onCancelDownload: (id: number) => void;
  onDeleteDownload: (id: number) => void;
}

const ChapterRow = memo(function ChapterRow({
  mangaId,
  chapter,
  isNext,
  queueItem,
  actionsOpen,
  hasUnreadBefore,
  onToggleActions,
  onToggleRead,
  onToggleBookmark,
  onMarkPreviousRead,
  onDownload,
  onCancelDownload,
  onDeleteDownload,
}: ChapterRowProps) {
  const date = formatUploadDate(chapter.uploadDate);
  const inProgress = !chapter.isRead && chapter.lastPageRead > 0;
  const progress = inProgress
    ? chapter.pageCount > 0
      ? `Página ${chapter.lastPageRead + 1} de ${chapter.pageCount}`
      : `Página ${chapter.lastPageRead + 1}`
    : null;
  const meta = [date, chapter.scanlator, progress].filter(Boolean).join(' · ');

  const isQueued = queueItem?.state === 'QUEUED' || queueItem?.state === 'DOWNLOADING';
  const isError = queueItem?.state === 'ERROR';
  const downloadPercent =
    queueItem?.state === 'DOWNLOADING' ? `${Math.round(Math.min(1, Math.max(0, queueItem.progress)) * 100)}%` : '…';

  const readFraction = inProgress && chapter.pageCount > 0 ? (chapter.lastPageRead + 1) / chapter.pageCount : 0;

  return (
    // content-visibility: rows off screen skip layout/paint (long chapter lists).
    <li
      data-testid="chapter-row"
      data-read={chapter.isRead}
      className={`rounded-xl transition-colors [contain-intrinsic-size:auto_4rem] [content-visibility:auto] ${
        isNext ? 'bg-accent/14' : 'hover:bg-raised/70'
      }`}
    >
      <div className="flex items-center gap-0.5 pr-1">
        <Link
          to={`/manga/${mangaId}/chapter/${chapter.id}`}
          className={`min-w-0 flex-1 rounded-xl py-3 pl-3 ${chapter.isRead ? 'text-faint' : 'text-fg'}`}
        >
          <span className="flex items-center gap-2">
            {chapter.isBookmarked && (
              <span role="img" aria-label="Marcador" className="text-obi">
                <Icon name="bookmark" filled className="size-4" />
              </span>
            )}
            <span className="truncate text-[0.9375rem] font-semibold">{chapter.name}</span>
            {isNext && (
              <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[0.6875rem] font-bold text-white">
                Siguiente
              </span>
            )}
          </span>
          {meta && <span className="mt-0.5 block truncate text-[0.8125rem] text-faint">{meta}</span>}
          {readFraction > 0 && (
            <span aria-hidden="true" className="mt-2 block h-1 max-w-52 overflow-hidden rounded-full bg-white/10">
              <span className="block h-full rounded-full bg-obi" style={{ width: `${readFraction * 100}%` }} />
            </span>
          )}
        </Link>

        {chapter.isDownloaded && !queueItem ? (
          <span
            role="img"
            aria-label="Descargado"
            title="Descargado en el servidor"
            className="flex size-10 shrink-0 items-center justify-center text-ok"
          >
            <Icon name="check" className="size-4.5" />
          </span>
        ) : isQueued ? (
          <button
            type="button"
            onClick={() => onCancelDownload(chapter.id)}
            aria-label={`Cancelar descarga de ${chapter.name}`}
            title="Cancelar descarga"
            className={iconButtonClass('ghost', 'size-10 text-xs text-accent-text tabular-nums')}
          >
            {downloadPercent}
          </button>
        ) : isError ? (
          <button
            type="button"
            onClick={() => onDownload(chapter.id)}
            aria-label={`Reintentar descarga de ${chapter.name}`}
            title="Error al descargar · Reintentar"
            className={iconButtonClass('ghost', 'size-10 text-danger')}
          >
            <Icon name="alert" className="size-4.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onDownload(chapter.id)}
            aria-label={`Descargar ${chapter.name}`}
            title="Descargar en el servidor"
            className={iconButtonClass()}
          >
            <Icon name="download" className="size-4.5" />
          </button>
        )}

        <button
          type="button"
          aria-expanded={actionsOpen}
          aria-label={`Acciones de ${chapter.name}`}
          onClick={() => onToggleActions(chapter.id)}
          className={iconButtonClass()}
        >
          <Icon name="more" />
        </button>
      </div>
      {actionsOpen && (
        <div className="flex flex-wrap gap-2 px-3 pt-1 pb-3">
          <ActionButton onClick={() => onToggleRead(chapter)}>
            {chapter.isRead ? 'Marcar como no leído' : 'Marcar como leído'}
          </ActionButton>
          {hasUnreadBefore && (
            <ActionButton onClick={() => onMarkPreviousRead(chapter)}>Marcar anteriores como leídos</ActionButton>
          )}
          <ActionButton onClick={() => onToggleBookmark(chapter)}>
            {chapter.isBookmarked ? 'Quitar marcador' : 'Añadir marcador'}
          </ActionButton>
          {chapter.isDownloaded ? (
            <ActionButton onClick={() => onDeleteDownload(chapter.id)}>Borrar descarga</ActionButton>
          ) : isQueued ? (
            <ActionButton onClick={() => onCancelDownload(chapter.id)}>Cancelar descarga</ActionButton>
          ) : (
            <ActionButton onClick={() => onDownload(chapter.id)}>Descargar capítulo</ActionButton>
          )}
        </div>
      )}
    </li>
  );
});

function ActionButton({
  onClick,
  disabled = false,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: string;
}) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={buttonClass('secondary', 'sm')}>
      {children}
    </button>
  );
}
