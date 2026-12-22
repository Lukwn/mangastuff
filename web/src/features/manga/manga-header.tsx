import { useState } from 'react';
import { Link } from 'react-router';
import type { MangaDetailFragment, MangaStatus } from '../../graphql/generated/graphql';
import { CategoryDialog } from './category-dialog';
import type { ReadTarget } from './chapter-utils';
import { TrackingDialog } from '../tracking/tracking-dialog';
import { useSetInLibrary, useUpdateMangaCategories } from './manga-queries';

const STATUS_LABELS: Record<MangaStatus, string> = {
  ONGOING: 'En publicación',
  COMPLETED: 'Completado',
  PUBLISHING_FINISHED: 'Publicación finalizada',
  ON_HIATUS: 'En pausa',
  CANCELLED: 'Cancelado',
  LICENSED: 'Licenciado',
  UNKNOWN: 'Estado desconocido',
};

interface MangaHeaderProps {
  manga: MangaDetailFragment;
  readTarget: ReadTarget | null;
  refreshing: boolean;
  onRefresh: () => void;
}

export function MangaHeader({ manga, readTarget, refreshing, onRefresh }: MangaHeaderProps) {
  const [coverFailed, setCoverFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [trackingOpen, setTrackingOpen] = useState(false);
  const setInLibrary = useSetInLibrary(manga.id);
  const updateCategories = useUpdateMangaCategories(manga.id);

  const authors = [...new Set([manga.author, manga.artist].filter((name): name is string => Boolean(name)))];
  const categoryNames = manga.categories.nodes.map((category) => category.name);
  const description = manga.description?.trim();
  // Only offer "show more" when the text can exceed the 3 clamped lines.
  const longDescription = description !== undefined && (description.length > 240 || description.split('\n').length > 3);

  return (
    <header className="relative isolate -mx-4 -mt-4 overflow-hidden px-4 pt-4 pb-2 sm:-mt-6 sm:pt-6">
      {/* Blurred cover as backdrop, faded into the page background. */}
      {manga.thumbnailUrl && !coverFailed && (
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <img src={manga.thumbnailUrl} alt="" className="h-full w-full scale-110 object-cover opacity-25 blur-2xl" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/40 to-black" />
        </div>
      )}

      <Link to="/library" className="inline-flex min-h-9 items-center text-sm text-neutral-400 hover:text-white">
        ← Biblioteca
      </Link>

      <div className="mt-3 flex flex-col gap-4 sm:mt-4 sm:flex-row sm:gap-5">
        <div className="flex items-start gap-4 sm:contents">
          <div className="w-28 shrink-0 sm:w-48">
            <div className="aspect-[2/3] overflow-hidden rounded-lg bg-neutral-900 shadow-2xl">
              {manga.thumbnailUrl && !coverFailed ? (
                <img
                  src={manga.thumbnailUrl}
                  alt={`Portada de ${manga.title}`}
                  onError={() => setCoverFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-4xl font-semibold text-neutral-700 sm:text-5xl">
                  {manga.title.slice(0, 1).toUpperCase()}
                </div>
              )}
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-2 pt-1 sm:hidden">
            <h1 className="line-clamp-3 text-xl font-semibold leading-snug tracking-tight">{manga.title}</h1>
            <p className="text-xs text-neutral-400">
              {[authors.join(' · ') || null, STATUS_LABELS[manga.status], manga.source?.displayName]
                .filter(Boolean)
                .join(' — ')}
            </p>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          <h1 className="hidden text-2xl font-semibold tracking-tight sm:block sm:text-3xl">{manga.title}</h1>
          <p className="hidden text-sm text-neutral-400 sm:block">
            {[authors.join(' · ') || null, STATUS_LABELS[manga.status], manga.source?.displayName]
              .filter(Boolean)
              .join(' — ')}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            {readTarget && (
              <Link
                to={`/manga/${manga.id}/chapter/${readTarget.chapter.id}`}
                className="flex min-h-10 w-full items-center justify-center truncate rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-black hover:bg-white sm:w-auto sm:max-w-full"
              >
                {readTarget.label}
              </Link>
            )}
            <button
              type="button"
              aria-pressed={manga.inLibrary}
              disabled={setInLibrary.isPending}
              onClick={() => setInLibrary.mutate(!manga.inLibrary)}
              className={`min-h-10 rounded-md border px-3 py-2 text-sm transition-colors disabled:opacity-50 ${
                manga.inLibrary
                  ? 'border-neutral-700 bg-neutral-800 text-white hover:bg-neutral-700'
                  : 'border-neutral-700 text-neutral-200 hover:bg-neutral-900'
              }`}
            >
              {manga.inLibrary ? '✓ En la biblioteca' : '+ Añadir a la biblioteca'}
            </button>
            {manga.inLibrary && (
              <button
                type="button"
                onClick={() => setCategoriesOpen(true)}
                className="min-h-10 rounded-md border border-neutral-700 px-3 py-2 text-sm text-neutral-200 hover:bg-neutral-900"
                title={categoryNames.length > 0 ? categoryNames.join(', ') : 'Default'}
              >
                Categorías{categoryNames.length > 0 ? `: ${categoryNames.join(', ')}` : ''}
              </button>
            )}
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="min-h-10 rounded-md border border-neutral-700 px-3 py-2 text-sm text-neutral-200 hover:bg-neutral-900 disabled:opacity-50"
            >
              {refreshing ? 'Actualizando…' : 'Actualizar'}
            </button>
            <button
              type="button"
              onClick={() => setTrackingOpen(true)}
              className="min-h-10 rounded-md border border-neutral-700 px-3 py-2 text-sm text-neutral-200 hover:bg-neutral-900"
            >
              {manga.trackRecords.nodes.length > 0 ? '✓ Seguimiento' : 'Seguimiento'}
            </button>
            {manga.inLibrary && (
              <Link
                to={`/browse/search?q=${encodeURIComponent(manga.title)}&migrar=${manga.id}`}
                className="px-2 py-2 text-sm text-neutral-400 underline hover:text-white"
              >
                Cambiar de fuente
              </Link>
            )}
            <Link
              to={`/browse/search?q=${encodeURIComponent(manga.title)}`}
              className="px-2 py-2 text-sm text-neutral-400 underline hover:text-white"
            >
              Buscar en otras fuentes
            </Link>
            {manga.realUrl && (
              <a
                href={manga.realUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-2 text-sm text-neutral-400 underline hover:text-white"
              >
                Ver en la web
              </a>
            )}
          </div>

          {setInLibrary.isError && (
            <p className="text-sm text-red-400">No se pudo actualizar la biblioteca: {setInLibrary.error.message}</p>
          )}
          {updateCategories.isError && (
            <p className="text-sm text-red-400">No se pudieron guardar las categorías: {updateCategories.error.message}</p>
          )}

          {manga.genre.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Géneros">
              {manga.genre.map((genre) => (
                <li key={genre} className="rounded-full border border-neutral-800 px-2.5 py-0.5 text-xs text-neutral-300">
                  {genre}
                </li>
              ))}
            </ul>
          )}

          {description && (
            <div>
              <p
                className={`text-sm leading-relaxed whitespace-pre-line text-neutral-300 ${
                  expanded || !longDescription ? '' : 'line-clamp-3'
                }`}
              >
                {description}
              </p>
              {longDescription && (
                <button
                  type="button"
                  onClick={() => setExpanded((value) => !value)}
                  className="mt-1 text-sm text-neutral-400 hover:text-white"
                >
                  {expanded ? 'Mostrar menos' : 'Mostrar más'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {trackingOpen && <TrackingDialog manga={manga} onClose={() => setTrackingOpen(false)} />}
      {categoriesOpen && (
        <CategoryDialog
          open
          current={manga.categories.nodes.map((category) => category.id)}
          saving={updateCategories.isPending}
          onSave={(change) =>
            updateCategories.mutate(change, { onSuccess: () => setCategoriesOpen(false) })
          }
          onClose={() => setCategoriesOpen(false)}
        />
      )}
    </header>
  );
}
