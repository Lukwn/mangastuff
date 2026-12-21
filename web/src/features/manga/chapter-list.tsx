import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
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
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  useDownloadStatusSync(downloadStatus.data);

  const visible = useMemo(
    () => visibleChapters(chapters, settings.chaptersDescending, settings.hideRead),
    [chapters, settings.chaptersDescending, settings.hideRead],
  );
  const readCount = chapters.filter((chapter) => chapter.isRead).length;
  // Lowest reading position still unread: any chapter after it has unread ones before.
  const firstUnreadOrder = chapters.reduce(
    (lowest, chapter) => (chapter.isRead ? lowest : Math.min(lowest, chapter.sourceOrder)),
    Number.POSITIVE_INFINITY,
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

  const update = (ids: number[], patch: ChapterPatch) => {
    if (ids.length > 0) updateChapters.mutate({ ids, patch });
    setOpenActions(null);
  };

  const enqueueIds = (ids: number[]) => {
    if (ids.length > 0) enqueue.mutate(ids);
    setDownloadMenuOpen(false);
    setConfirmDeleteAll(false);
  };

  const downloadError = enqueue.error ?? dequeue.error ?? deleteDownloaded.error;

  return (
    <section aria-labelledby="chapters-title" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-900 pb-3">
        <h2 id="chapters-title" className="mr-auto text-lg font-semibold">
          {chapters.length} {chapters.length === 1 ? 'capítulo' : 'capítulos'}
          <span className="ml-2 text-sm font-normal text-neutral-500">
            {readCount} {readCount === 1 ? 'leído' : 'leídos'}
          </span>
        </h2>
        {mangaQueuedCount > 0 && (
          <Link
            to="/downloads"
            className="rounded-md border border-neutral-800 px-2.5 py-1.5 text-xs text-neutral-300 tabular-nums hover:bg-neutral-900 hover:text-white"
          >
            Cola ({mangaQueuedCount}) →
          </Link>
        )}
        {chapters.length > 0 && (
          <button
            type="button"
            aria-expanded={downloadMenuOpen}
            onClick={() => {
              setDownloadMenuOpen((open) => !open);
              setConfirmDeleteAll(false);
            }}
            className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
              downloadMenuOpen
                ? 'border-neutral-200 bg-neutral-100 text-black'
                : 'border-neutral-800 text-neutral-300 hover:text-white'
            }`}
          >
            Descargar
          </button>
        )}
        <button
          type="button"
          aria-pressed={settings.hideRead}
          onClick={() => settings.setHideRead(!settings.hideRead)}
          className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
            settings.hideRead
              ? 'border-neutral-200 bg-neutral-100 text-black'
              : 'border-neutral-800 text-neutral-300 hover:text-white'
          }`}
        >
          Ocultar leídos
        </button>
        <button
          type="button"
          onClick={settings.toggleChaptersDescending}
          aria-label={settings.chaptersDescending ? 'Más recientes primero' : 'Más antiguos primero'}
          title={settings.chaptersDescending ? 'Más recientes primero' : 'Más antiguos primero'}
          className="rounded-md border border-neutral-800 px-3 py-1.5 text-sm text-neutral-300 hover:text-white"
        >
          {settings.chaptersDescending ? '↓ Recientes' : '↑ Antiguos'}
        </button>
      </div>

      {downloadMenuOpen && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-900 bg-neutral-950/70 p-3">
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
            <span className="text-xs text-neutral-500">Todos los capítulos ya están descargados o en cola.</span>
          )}
          {downloadedIds.length > 0 &&
            (confirmDeleteAll ? (
              <div className="ml-auto flex items-center gap-1.5 text-sm">
                <span className="text-neutral-400">¿Borrar {downloadedIds.length}?</span>
                <button
                  type="button"
                  disabled={deleteDownloaded.isPending}
                  onClick={() => {
                    deleteDownloaded.mutate(downloadedIds);
                    setConfirmDeleteAll(false);
                    setDownloadMenuOpen(false);
                  }}
                  className="rounded-md bg-red-900/60 px-2.5 py-1.5 text-red-100 hover:bg-red-800 disabled:opacity-50"
                >
                  Sí
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(false)}
                  className="rounded-md border border-neutral-800 px-2.5 py-1.5 text-neutral-300 hover:text-white"
                >
                  No
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(true)}
                className="ml-auto rounded-md border border-red-900/50 px-3 py-1.5 text-sm text-red-300 hover:bg-red-950/50"
              >
                {`Borrar descargados (${downloadedIds.length})`}
              </button>
            ))}
        </div>
      )}

      {updateChapters.isError && (
        <p className="text-sm text-red-400">No se pudo actualizar el capítulo: {updateChapters.error.message}</p>
      )}
      {downloadError && (
        <p role="alert" className="text-sm text-red-400">
          Error en la descarga: {downloadError.message}
        </p>
      )}

      {visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-neutral-500">
          {chapters.length === 0 ? 'Este manga no tiene capítulos.' : 'Todos los capítulos están leídos.'}
        </p>
      ) : (
        <ul className="divide-y divide-neutral-900">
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
                onToggleActions={() => setOpenActions((current) => (current === chapter.id ? null : chapter.id))}
                onToggleRead={() =>
                  update([chapter.id], chapter.isRead ? { isRead: false, lastPageRead: 0 } : { isRead: true })
                }
                onToggleBookmark={() => update([chapter.id], { isBookmarked: !chapter.isBookmarked })}
                onMarkPreviousRead={() => update(unreadBefore(chapters, chapter), { isRead: true })}
                hasUnreadBefore={firstUnreadOrder < chapter.sourceOrder}
                onDownload={() => {
                  enqueue.mutate([chapter.id]);
                  setOpenActions(null);
                }}
                onCancelDownload={() => {
                  dequeue.mutate([chapter.id]);
                  setOpenActions(null);
                }}
                onDeleteDownload={() => {
                  deleteDownloaded.mutate([chapter.id]);
                  setOpenActions(null);
                }}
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
  onToggleActions: () => void;
  onToggleRead: () => void;
  onToggleBookmark: () => void;
  onMarkPreviousRead: () => void;
  onDownload: () => void;
  onCancelDownload: () => void;
  onDeleteDownload: () => void;
}

function ChapterRow({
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

  return (
    // content-visibility: rows off screen skip layout/paint (long chapter lists).
    <li
      data-testid="chapter-row"
      data-read={chapter.isRead}
      className="[contain-intrinsic-size:auto_4rem] [content-visibility:auto]"
    >
      <div className="flex items-center gap-1">
        <Link
          to={`/manga/${mangaId}/chapter/${chapter.id}`}
          className={`min-w-0 flex-1 rounded-md px-2 py-3 hover:bg-neutral-900 ${
            chapter.isRead ? 'text-neutral-500' : 'text-neutral-100'
          }`}
        >
          <span className="flex items-center gap-2">
            {isNext && <span aria-label="Siguiente para leer" className="size-1.5 shrink-0 rounded-full bg-neutral-100" />}
            {chapter.isBookmarked && (
              <span aria-label="Marcador" className="text-amber-400">
                ★
              </span>
            )}
            <span className="truncate text-sm font-medium">{chapter.name}</span>
          </span>
          {(meta || chapter.isDownloaded) && (
            <span className="mt-0.5 flex items-center gap-2 text-xs text-neutral-500">
              {meta && <span className="truncate">{meta}</span>}
              {chapter.isDownloaded && (
                <span className="text-emerald-400" title="Descargado en el servidor">
                  ↓
                </span>
              )}
            </span>
          )}
        </Link>

        {chapter.isDownloaded && !queueItem ? (
          <span
            aria-label="Descargado"
            title="Descargado en el servidor"
            className="flex size-10 shrink-0 items-center justify-center text-sm text-emerald-400"
          >
            ✓
          </span>
        ) : isQueued ? (
          <button
            type="button"
            onClick={onCancelDownload}
            aria-label={`Cancelar descarga de ${chapter.name}`}
            title="Cancelar descarga"
            className="flex size-10 shrink-0 items-center justify-center rounded-md text-xs text-neutral-300 tabular-nums hover:bg-neutral-900 hover:text-white"
          >
            {downloadPercent}
          </button>
        ) : isError ? (
          <button
            type="button"
            onClick={onDownload}
            aria-label={`Reintentar descarga de ${chapter.name}`}
            title="Error al descargar · Reintentar"
            className="flex size-10 shrink-0 items-center justify-center rounded-md text-sm font-semibold text-amber-400 hover:bg-neutral-900"
          >
            !
          </button>
        ) : (
          <button
            type="button"
            onClick={onDownload}
            aria-label={`Descargar ${chapter.name}`}
            title="Descargar en el servidor"
            className="flex size-10 shrink-0 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-900 hover:text-white"
          >
            ↓
          </button>
        )}

        <button
          type="button"
          aria-expanded={actionsOpen}
          aria-label={`Acciones de ${chapter.name}`}
          onClick={onToggleActions}
          className="flex size-10 shrink-0 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-900 hover:text-white"
        >
          ⋯
        </button>
      </div>
      {actionsOpen && (
        <div className="flex flex-wrap gap-2 px-2 pb-3">
          <ActionButton onClick={onToggleRead}>
            {chapter.isRead ? 'Marcar como no leído' : 'Marcar como leído'}
          </ActionButton>
          {hasUnreadBefore && <ActionButton onClick={onMarkPreviousRead}>Marcar anteriores como leídos</ActionButton>}
          <ActionButton onClick={onToggleBookmark}>
            {chapter.isBookmarked ? 'Quitar marcador' : 'Añadir marcador'}
          </ActionButton>
          {chapter.isDownloaded ? (
            <ActionButton onClick={onDeleteDownload}>Borrar descarga</ActionButton>
          ) : isQueued ? (
            <ActionButton onClick={onCancelDownload}>Cancelar descarga</ActionButton>
          ) : (
            <ActionButton onClick={onDownload}>Descargar capítulo</ActionButton>
          )}
        </div>
      )}
    </li>
  );
}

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
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded-md border border-neutral-800 px-3 py-1.5 text-sm text-neutral-200 hover:bg-neutral-900 disabled:opacity-50"
    >
      {children}
    </button>
  );
}
