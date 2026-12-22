import { useState } from 'react';
import { Link } from 'react-router';
import { Backdrop } from '../../components/backdrop';
import { ErrorText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { MangaCover } from '../../components/manga-cover';
import { BackLink } from '../../components/page-header';
import { TEXT_LINK, buttonClass } from '../../components/styles';
import type { MangaDetailFragment, MangaStatus } from '../../graphql/generated/graphql';
import { useLightFrom } from '../../lib/ambient-art';
import { COVER_TRANSITION } from '../../lib/view-transition';
import { useMangaArt } from '../home/manga-art';
import { CategoryDialog } from './category-dialog';
import type { ReadTarget } from './chapter-utils';
import { TrackingDialog } from '../tracking/tracking-dialog';
import { useSetInLibrary, useUpdateMangaCategories } from './manga-queries';

const STATUS_LABELS: Record<MangaStatus, string | null> = {
  ONGOING: 'En publicación',
  COMPLETED: 'Completado',
  PUBLISHING_FINISHED: 'Publicación finalizada',
  ON_HIATUS: 'En pausa',
  CANCELLED: 'Cancelado',
  LICENSED: 'Licenciado',
  UNKNOWN: null,
};

interface MangaHeaderProps {
  manga: MangaDetailFragment;
  readTarget: ReadTarget | null;
  refreshing: boolean;
  onRefresh: () => void;
}

export function MangaHeader({ manga, readTarget, refreshing, onRefresh }: MangaHeaderProps) {
  const art = useMangaArt(manga);
  useLightFrom(manga.thumbnailUrl);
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

  const details = [
    authors.join(' · ') || null,
    STATUS_LABELS[manga.status],
    manga.source?.displayName,
  ].filter(Boolean);

  return (
    <header className="bleed relative isolate -mt-[calc(1.25rem+env(safe-area-inset-top))] pt-[calc(0.75rem+env(safe-area-inset-top))] sm:-mt-8 sm:pt-6">
      <div className="absolute inset-x-0 top-0 -z-10 h-[24rem] sm:h-[27rem]">
        <Backdrop cover={manga.thumbnailUrl} banner={art?.bannerImage} />
      </div>
      <BackLink to="/library">Biblioteca</BackLink>

      <div className="mt-24 grid grid-cols-[auto_minmax(0,1fr)] items-end gap-x-4 gap-y-5 sm:mt-32 sm:gap-x-8 lg:mt-40">
        <div className="w-28 sm:row-span-2 sm:w-44 sm:self-start lg:w-56" style={{ viewTransitionName: COVER_TRANSITION }}>
          <MangaCover
            title={manga.title}
            thumbnailUrl={manga.thumbnailUrl}
            alt={`Portada de ${manga.title}`}
            eager
          />
        </div>
        <div className="min-w-0 space-y-2 sm:space-y-3">
          <h1 className="line-clamp-4 pb-[0.12em] wrap-anywhere text-[1.625rem] leading-[1.1] font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
            {manga.title}
          </h1>
          <p className="text-[0.8125rem] font-medium text-soft sm:text-sm">{details.join(' · ')}</p>
        </div>

        <div className="col-span-2 space-y-5 sm:col-span-1 sm:col-start-2">
          <div className="flex flex-wrap items-center gap-2">
            {readTarget && (
              <Link
                to={`/manga/${manga.id}/chapter/${readTarget.chapter.id}`}
                className={buttonClass('primary', 'lg', 'w-full sm:w-auto')}
              >
                <Icon name="play" filled className="size-4.5" />
                <span className="truncate">{readTarget.label}</span>
              </Link>
            )}
            <button
              type="button"
              aria-pressed={manga.inLibrary}
              disabled={setInLibrary.isPending}
              onClick={() => setInLibrary.mutate(!manga.inLibrary)}
              className={buttonClass('secondary', 'md', 'sm:h-12')}
            >
              <Icon name={manga.inLibrary ? 'check' : 'plus'} className={`size-4.5 ${manga.inLibrary ? 'text-ok' : ''}`} />
              {manga.inLibrary ? 'En la biblioteca' : 'Añadir a la biblioteca'}
            </button>
            {manga.inLibrary && (
              <button
                type="button"
                onClick={() => setCategoriesOpen(true)}
                aria-label={`Categorías: ${categoryNames.join(', ') || 'Default'}`}
                className={buttonClass('secondary', 'md', 'min-w-0 shrink sm:h-12')}
              >
                <Icon name="folder" className="size-4.5" />
                <span className="truncate">{categoryNames.join(', ') || 'Categorías'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTrackingOpen(true)}
              className={buttonClass('secondary', 'md', 'sm:h-12')}
            >
              <Icon name="tracking" className={`size-4.5 ${manga.trackRecords.nodes.length > 0 ? 'text-ok' : ''}`} />
              Seguimiento
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className={buttonClass('secondary', 'md', 'sm:h-12')}
            >
              <Icon name="refresh" className={`size-4.5 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Actualizando…' : 'Actualizar'}
            </button>
          </div>

          {setInLibrary.isError && (
            <ErrorText>No se pudo actualizar la biblioteca: {setInLibrary.error.message}</ErrorText>
          )}
          {updateCategories.isError && (
            <ErrorText>No se pudieron guardar las categorías: {updateCategories.error.message}</ErrorText>
          )}

          {description && (
            <div>
              <p
                className={`max-w-[72ch] text-[0.9375rem] leading-relaxed text-soft ${
                  expanded || !longDescription ? 'whitespace-pre-line' : 'line-clamp-3'
                }`}
              >
                {description}
              </p>
              {longDescription && (
                <button
                  type="button"
                  onClick={() => setExpanded((value) => !value)}
                  className={`mt-1.5 text-sm ${TEXT_LINK}`}
                >
                  {expanded ? 'Mostrar menos' : 'Mostrar más'}
                </button>
              )}
            </div>
          )}

          {manga.genre.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Géneros">
              {manga.genre.map((genre) => (
                <li key={genre} className="rounded-full bg-raised px-3 py-1 text-xs font-medium text-muted">
                  {genre}
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-muted">
            {manga.inLibrary && (
              <Link
                to={`/browse/search?q=${encodeURIComponent(manga.title)}&migrar=${manga.id}`}
                className={SECONDARY_LINK}
              >
                <Icon name="swap" className="size-4" />
                Cambiar de fuente
              </Link>
            )}
            <Link to={`/browse/search?q=${encodeURIComponent(manga.title)}`} className={SECONDARY_LINK}>
              <Icon name="search" className="size-4" />
              Buscar en otras fuentes
            </Link>
            {manga.realUrl && (
              <a href={manga.realUrl} target="_blank" rel="noopener noreferrer" className={SECONDARY_LINK}>
                <Icon name="external" className="size-4" />
                Ver en la web
              </a>
            )}
          </div>
        </div>
      </div>

      {trackingOpen && <TrackingDialog manga={manga} onClose={() => setTrackingOpen(false)} />}
      {categoriesOpen && (
        <CategoryDialog
          current={manga.categories.nodes.map((category) => category.id)}
          saving={updateCategories.isPending}
          onSave={(change) => updateCategories.mutate(change, { onSuccess: () => setCategoriesOpen(false) })}
          onClose={() => setCategoriesOpen(false)}
        />
      )}
    </header>
  );
}

const SECONDARY_LINK = 'inline-flex items-center gap-1.5 py-1 transition-colors hover:text-fg';
