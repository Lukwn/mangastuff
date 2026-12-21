import { useQuery } from '@tanstack/react-query';
import { memo, useCallback, useMemo, useState } from 'react';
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
                ? 'border-indigo-400 bg-indigo-500 text-white'
                : 'border-[#2B2B3F] text-neutral-300 hover:border-indigo-500/50 hover:text-white'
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
              ? 'border-indigo-400 bg-indigo-500 text-white'
              : 'border-[#2B2B3F] text-neutral-300 hover:border-indigo-500/50 hover:text-white'
          }`}
        >
          Ocultar leídos
        </button>
        <button
          type="button"
          onClick={settings.toggleChaptersDescending}
          aria-label={settings.chaptersDescending ? 'Más recientes primero' : 'Más antiguos primero'}
          title={settings.chaptersDescending ? 'Más recientes primero' : 'Más antiguos primero'}
          className="rounded-md border border-[#2B2B3F] px-3 py-1.5 text-sm text-neutral-300 hover:border-indigo-500/50 hover:text-white"
        >
          {settings.chaptersDescending ? '↓ Recientes' : '↑ Antiguos'}
        </button>
      </div>

      {chapters.length >= 25 && (
        <input
          type="search"
          aria-label="Filtrar capítulos"
          placeholder="Filtrar capítulo (ej. 120)…"
          value={chapterQuery}
          onChange={(event) => setChapterQuery(event.target.value)}
          className="w-full rounded-lg border border-[#2B2B3F] bg-[#161621] px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-indigo-400 focus:outline-none sm:max-w-xs"
        />
      )}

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
          {chapters.length === 0
            ? 'Este manga no tiene capítulos.'
            : chapterQuery.trim()
              ? 'No hay capítulos que coincidan con el filtro.'
              : 'Todos los capítulos están leídos.'}
        </p>
      ) : (
        <ul className="divide-y divide-[#222232]">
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
          className={`min-w-0 flex-1 rounded-md px-2 py-3 hover:bg-[#1A1A28] ${
            chapter.isRead ? 'text-neutral-500' : 'text-neutral-100'
          }`}
        >
          <span className="flex items-center gap-2">
            {isNext && <span aria-label="Siguiente para leer" className="size-2 shrink-0 rounded-full bg-indigo-400" />}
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
            onClick={() => onCancelDownload(chapter.id)}
            aria-label={`Cancelar descarga de ${chapter.name}`}
            title="Cancelar descarga"
            className="flex size-10 shrink-0 items-center justify-center rounded-md text-xs text-indigo-300 tabular-nums hover:bg-[#1A1A28] hover:text-white"
          >
            {downloadPercent}
          </button>
        ) : isError ? (
          <button
            type="button"
            onClick={() => onDownload(chapter.id)}
            aria-label={`Reintentar descarga de ${chapter.name}`}
            title="Error al descargar · Reintentar"
            className="flex size-10 shrink-0 items-center justify-center rounded-md text-sm font-semibold text-amber-400 hover:bg-[#1A1A28]"
          >
            !
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onDownload(chapter.id)}
            aria-label={`Descargar ${chapter.name}`}
            title="Descargar en el servidor"
            className="flex size-10 shrink-0 items-center justify-center rounded-md text-neutral-400 hover:bg-[#1A1A28] hover:text-white"
          >
            ↓
          </button>
        )}

        <button
          type="button"
          aria-expanded={actionsOpen}
          aria-label={`Acciones de ${chapter.name}`}
          onClick={() => onToggleActions(chapter.id)}
          className="flex size-10 shrink-0 items-center justify-center rounded-md text-neutral-400 hover:bg-[#1A1A28] hover:text-white"
        >
          ⋯
        </button>
      </div>
      {actionsOpen && (
        <div className="flex flex-wrap gap-2 px-2 pb-3">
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
