import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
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
  const [openActions, setOpenActions] = useState<number | null>(null);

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

  const update = (ids: number[], patch: ChapterPatch) => {
    if (ids.length > 0) updateChapters.mutate({ ids, patch });
    setOpenActions(null);
  };

  return (
    <section aria-labelledby="chapters-title" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-900 pb-3">
        <h2 id="chapters-title" className="mr-auto text-lg font-semibold">
          {chapters.length} {chapters.length === 1 ? 'capítulo' : 'capítulos'}
          <span className="ml-2 text-sm font-normal text-neutral-500">
            {readCount} {readCount === 1 ? 'leído' : 'leídos'}
          </span>
        </h2>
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

      {updateChapters.isError && (
        <p className="text-sm text-red-400">No se pudo actualizar el capítulo: {updateChapters.error.message}</p>
      )}

      {visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-neutral-500">
          {chapters.length === 0 ? 'Este manga no tiene capítulos.' : 'Todos los capítulos están leídos.'}
        </p>
      ) : (
        <ul className="divide-y divide-neutral-900">
          {visible.map((chapter) => (
            <ChapterRow
              key={chapter.id}
              mangaId={mangaId}
              chapter={chapter}
              isNext={chapter.id === nextChapterId}
              actionsOpen={openActions === chapter.id}
              onToggleActions={() => setOpenActions((current) => (current === chapter.id ? null : chapter.id))}
              onToggleRead={() =>
                update([chapter.id], chapter.isRead ? { isRead: false, lastPageRead: 0 } : { isRead: true })
              }
              onToggleBookmark={() => update([chapter.id], { isBookmarked: !chapter.isBookmarked })}
              onMarkPreviousRead={() => update(unreadBefore(chapters, chapter), { isRead: true })}
              hasUnreadBefore={firstUnreadOrder < chapter.sourceOrder}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

interface ChapterRowProps {
  mangaId: number;
  chapter: ChapterListItemFragment;
  isNext: boolean;
  actionsOpen: boolean;
  hasUnreadBefore: boolean;
  onToggleActions: () => void;
  onToggleRead: () => void;
  onToggleBookmark: () => void;
  onMarkPreviousRead: () => void;
}

function ChapterRow({
  mangaId,
  chapter,
  isNext,
  actionsOpen,
  hasUnreadBefore,
  onToggleActions,
  onToggleRead,
  onToggleBookmark,
  onMarkPreviousRead,
}: ChapterRowProps) {
  const date = formatUploadDate(chapter.uploadDate);
  const inProgress = !chapter.isRead && chapter.lastPageRead > 0;
  const progress = inProgress
    ? chapter.pageCount > 0
      ? `Página ${chapter.lastPageRead + 1} de ${chapter.pageCount}`
      : `Página ${chapter.lastPageRead + 1}`
    : null;
  const meta = [date, chapter.scanlator, progress].filter(Boolean).join(' · ');

  return (
    // content-visibility: rows off screen skip layout/paint (long chapter lists).
    <li
      data-testid="chapter-row"
      data-read={chapter.isRead}
      className="[contain-intrinsic-size:auto_4rem] [content-visibility:auto]"
    >
      <div className="flex items-center gap-2">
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
              {chapter.isDownloaded && <span title="Descargado">↓</span>}
            </span>
          )}
        </Link>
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
        </div>
      )}
    </li>
  );
}

function ActionButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md border border-neutral-800 px-3 py-1.5 text-sm text-neutral-200 hover:bg-neutral-900"
    >
      {children}
    </button>
  );
}
