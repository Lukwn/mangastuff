import { useQuery } from '@tanstack/react-query';
import { memo, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { SearchForm } from '../browse/search-form';
import { libraryMangasQueryOptions } from '../library/library-queries';
import type { LibraryManga } from '../library/library-utils';
import { MangaCard } from '../library/manga-card';
import type { DiscoverMedia, DiscoverOrigin } from './anilist-client';
import { DiscoverPreviewDialog } from './discover-preview-dialog';
import { discoverHomeQueryOptions } from './home-queries';
import { useHomeSettings } from './home-settings';
import {
  buildLibraryTitleIndex,
  cleanDescription,
  continueReadingMangas,
  findInLibrary,
  genreLabel,
  originLabel,
  preferredTitle,
  recentLibraryUpdates,
  searchTitles,
  topLibraryGenres,
} from './home-utils';

const ORIGIN_OPTIONS: { value: DiscoverOrigin; label: string }[] = [
  { value: 'ALL', label: 'Todos' },
  { value: 'JP', label: 'Manga' },
  { value: 'KR', label: 'Manhwa' },
  { value: 'CN', label: 'Manhua' },
];

export function HomePage() {
  const navigate = useNavigate();
  const mangas = useQuery(libraryMangasQueryOptions());
  const { origin, setOrigin } = useHomeSettings();
  const [selected, setSelected] = useState<DiscoverMedia | null>(null);

  const libraryList = useMemo(() => mangas.data ?? [], [mangas.data]);
  const titleIndex = useMemo(() => buildLibraryTitleIndex(libraryList), [libraryList]);
  const continueReading = useMemo(() => continueReadingMangas(libraryList), [libraryList]);
  const recentUpdates = useMemo(() => recentLibraryUpdates(libraryList), [libraryList]);
  const topGenres = useMemo(() => topLibraryGenres(libraryList, 3), [libraryList]);

  const discover = useQuery(
    discoverHomeQueryOptions({
      origin,
      genres: topGenres,
      enabled: !mangas.isPending,
    }),
  );

  const featured = useMemo(() => {
    const trending = discover.data?.trending ?? [];
    return trending.find((item) => item.bannerImage) ?? trending[0] ?? null;
  }, [discover.data]);

  const recommended = useMemo(
    () => (discover.data?.recommended ?? []).filter((item) => !findInLibrary(item, titleIndex)),
    [discover.data, titleIndex],
  );

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold tracking-tight">Inicio</h1>
        <div className="w-full sm:w-80">
          <SearchForm
            initialQuery=""
            placeholder="Buscar manga en tus extensiones…"
            onSearch={(value) => {
              if (value) void navigate(`/browse/search?q=${encodeURIComponent(value)}`);
            }}
          />
        </div>
      </div>

      {continueReading.length > 0 && (
        <LibraryRail
          title="Seguir leyendo"
          mangas={continueReading}
          action={
            <Link to="/library" className="text-sm text-neutral-400 hover:text-white">
              Biblioteca →
            </Link>
          }
        />
      )}

      {recentUpdates.length > 0 && (
        <LibraryRail title="Novedades en tu biblioteca" mangas={recentUpdates} />
      )}

      <section aria-labelledby="discover-heading" className="space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="discover-heading" className="mr-auto text-xl font-semibold tracking-tight">
            Descubrir
          </h2>
          <div role="group" aria-label="Filtrar por origen" className="flex flex-wrap gap-1.5">
            {ORIGIN_OPTIONS.map((option) => {
              const active = origin === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setOrigin(option.value)}
                  className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                    active
                      ? 'border-neutral-200 bg-neutral-100 font-medium text-black'
                      : 'border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-white'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {discover.isPending ? (
          <DiscoverSkeleton />
        ) : discover.isError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-lg border border-red-900/60 bg-red-950/30 px-4 py-3 text-sm text-red-300"
          >
            <span className="mr-auto">No se pudieron cargar las sugerencias: {discover.error.message}</span>
            <button
              type="button"
              onClick={() => void discover.refetch()}
              className="rounded-md bg-neutral-800 px-3 py-1.5 text-neutral-100 hover:bg-neutral-700"
            >
              Reintentar
            </button>
          </div>
        ) : (
          <div className="space-y-7">
            {featured && (
              <FeaturedHero
                media={featured}
                libraryMatch={findInLibrary(featured, titleIndex)}
                onOpenPreview={() => setSelected(featured)}
              />
            )}

            <DiscoverShelf
              title="En tendencia"
              items={discover.data.trending}
              originFilter={origin}
              titleIndex={titleIndex}
              onSelect={setSelected}
            />

            <DiscoverShelf
              title="Nuevos estrenos"
              items={discover.data.newReleases}
              originFilter={origin}
              titleIndex={titleIndex}
              onSelect={setSelected}
            />

            {topGenres.length > 0 && recommended.length > 0 && (
              <DiscoverShelf
                title="Para ti"
                subtitle={`Según tu biblioteca: ${topGenres.map(genreLabel).join(', ')}`}
                items={recommended}
                originFilter={origin}
                titleIndex={titleIndex}
                onSelect={setSelected}
              />
            )}

            <DiscoverShelf
              title="Populares en emisión"
              items={discover.data.popularReleasing}
              originFilter={origin}
              titleIndex={titleIndex}
              onSelect={setSelected}
            />

            <DiscoverShelf
              title="Mejor valorados"
              items={discover.data.topRated}
              originFilter={origin}
              titleIndex={titleIndex}
              onSelect={setSelected}
            />
          </div>
        )}
      </section>

      {selected && (
        <DiscoverPreviewDialog
          key={selected.id}
          media={selected}
          libraryMatch={findInLibrary(selected, titleIndex)}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function LibraryRail({
  title,
  mangas,
  action,
}: {
  title: string;
  mangas: readonly LibraryManga[];
  action?: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {action}
      </div>
      <ul className="no-scrollbar -mx-4 flex snap-x snap-proximity gap-2.5 overflow-x-auto px-4 pb-2 sm:gap-3">
        {mangas.map((manga) => (
          <li key={manga.id} className="w-28 shrink-0 snap-start sm:w-36">
            <MangaCard manga={manga} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function FeaturedHero({
  media,
  libraryMatch,
  onOpenPreview,
}: {
  media: DiscoverMedia;
  libraryMatch: LibraryManga | undefined;
  onOpenPreview: () => void;
}) {
  const title = preferredTitle(media);
  const synopsis = cleanDescription(media.description);
  const altTitles = searchTitles(media);
  const primarySearch = altTitles[0] ?? title;

  return (
    <article className="relative isolate overflow-hidden rounded-xl border border-neutral-800/80 bg-neutral-950">
      {(media.bannerImage || media.coverImage.extraLarge) && (
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <img
            src={media.bannerImage ?? media.coverImage.extraLarge ?? ''}
            alt=""
            className="h-full w-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/95 via-black/75 to-black/30" />
        </div>
      )}

      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:gap-4 sm:p-6">
        <div className="flex items-start gap-3 sm:contents">
          <button
            type="button"
            onClick={onOpenPreview}
            className="w-20 shrink-0 overflow-hidden rounded-lg bg-neutral-900 shadow-2xl sm:w-28 md:w-32"
          >
            <div className="aspect-[2/3]">
              {media.coverImage.large && (
                <img src={media.coverImage.large} alt={`Portada de ${title}`} className="h-full w-full object-cover" />
              )}
            </div>
          </button>

          <div className="min-w-0 flex-1 space-y-1.5 sm:hidden">
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-300">
              <span className="rounded-full border border-neutral-700 bg-black/50 px-2 py-0.5 font-medium">
                Destacado
              </span>
              {media.averageScore !== null && <span>★ {media.averageScore}%</span>}
              {originLabel(media.countryOfOrigin) && <span>{originLabel(media.countryOfOrigin)}</span>}
            </div>
            <h3 className="line-clamp-2 text-lg font-semibold leading-snug tracking-tight">{title}</h3>
            {media.genres.length > 0 && (
              <p className="line-clamp-1 text-xs text-neutral-400">{media.genres.slice(0, 3).map(genreLabel).join(' · ')}</p>
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="hidden flex-wrap items-center gap-2 text-xs text-neutral-300 sm:flex">
            <span className="rounded-full border border-neutral-700 bg-black/50 px-2 py-0.5 font-medium">
              Destacado
            </span>
            {media.averageScore !== null && <span>★ {media.averageScore}%</span>}
            {originLabel(media.countryOfOrigin) && <span>{originLabel(media.countryOfOrigin)}</span>}
          </div>
          <h3 className="hidden text-xl font-semibold tracking-tight sm:block sm:text-2xl">{title}</h3>
          {media.genres.length > 0 && (
            <p className="hidden text-xs text-neutral-400 sm:block">{media.genres.slice(0, 4).map(genreLabel).join(' · ')}</p>
          )}
          {synopsis && (
            <p className="line-clamp-2 max-w-2xl text-sm leading-relaxed text-neutral-300">{synopsis}</p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenPreview}
              className="rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-black hover:bg-white"
            >
              Ver detalles
            </button>
            {libraryMatch ? (
              <Link
                to={`/manga/${libraryMatch.id}`}
                className="rounded-md border border-neutral-700 bg-black/40 px-4 py-2 text-sm text-neutral-100 hover:bg-neutral-900"
              >
                Abrir en biblioteca
              </Link>
            ) : (
              <Link
                to={`/browse/search?q=${encodeURIComponent(primarySearch)}`}
                state={{ altTitles }}
                className="rounded-md border border-neutral-700 bg-black/40 px-4 py-2 text-sm text-neutral-100 hover:bg-neutral-900"
              >
                Buscar en extensiones
              </Link>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

function DiscoverShelf({
  title,
  subtitle,
  items,
  originFilter,
  titleIndex,
  onSelect,
}: {
  title: string;
  subtitle?: string;
  items: readonly DiscoverMedia[];
  originFilter: DiscoverOrigin;
  titleIndex: ReadonlyMap<string, LibraryManga>;
  onSelect: (media: DiscoverMedia) => void;
}) {
  if (items.length === 0) return null;

  return (
    <section aria-label={title} className="space-y-3">
      <div>
        <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
        {subtitle && <p className="text-xs text-neutral-500">{subtitle}</p>}
      </div>
      <ul className="no-scrollbar -mx-4 flex snap-x snap-proximity gap-2.5 overflow-x-auto px-4 pb-2 sm:gap-3">
        {items.map((media) => (
          <li key={media.id} className="w-28 shrink-0 snap-start sm:w-36">
            <DiscoverCard
              media={media}
              showOriginBadge={originFilter === 'ALL' && (media.countryOfOrigin === 'KR' || media.countryOfOrigin === 'CN')}
              inLibrary={Boolean(findInLibrary(media, titleIndex))}
              onSelect={onSelect}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

const DiscoverCard = memo(function DiscoverCard({
  media,
  showOriginBadge,
  inLibrary,
  onSelect,
}: {
  media: DiscoverMedia;
  showOriginBadge: boolean;
  inLibrary: boolean;
  onSelect: (media: DiscoverMedia) => void;
}) {
  const title = preferredTitle(media);
  const badge = showOriginBadge ? originLabel(media.countryOfOrigin) : null;

  return (
    <button
      type="button"
      onClick={() => onSelect(media)}
      className="group block w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-neutral-200"
    >
      <div className="relative aspect-[2/3] overflow-hidden rounded-lg bg-neutral-900">
        {media.coverImage.large ? (
          <img
            src={media.coverImage.large}
            alt={`Portada de ${title}`}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-3xl font-semibold text-neutral-700">
            {title.slice(0, 1).toUpperCase()}
          </div>
        )}
        {media.averageScore !== null && (
          <span className="absolute top-1.5 left-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-xs font-medium text-neutral-100 tabular-nums backdrop-blur">
            ★ {media.averageScore}
          </span>
        )}
        {inLibrary && (
          <span
            title="En tu biblioteca"
            className="absolute top-1.5 right-1.5 rounded-md bg-emerald-950/90 px-1.5 py-0.5 text-xs font-semibold text-emerald-300 backdrop-blur"
          >
            ✓
          </span>
        )}
        {badge && (
          <span className="absolute bottom-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-neutral-200 uppercase backdrop-blur">
            {badge}
          </span>
        )}
      </div>
      <p className="mt-1.5 line-clamp-2 text-sm leading-snug text-neutral-200" title={title}>
        {title}
      </p>
    </button>
  );
});

function DiscoverSkeleton() {
  return (
    <div className="space-y-7" aria-busy="true" aria-label="Cargando sugerencias">
      <div className="h-44 animate-pulse rounded-xl bg-neutral-900 sm:h-52" />
      {Array.from({ length: 2 }, (_, shelf) => (
        <div key={shelf} className="space-y-3">
          <div className="h-5 w-40 animate-pulse rounded bg-neutral-900" />
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="w-28 shrink-0 space-y-2 sm:w-36">
                <div className="aspect-[2/3] animate-pulse rounded-lg bg-neutral-900" />
                <div className="h-3 w-3/4 animate-pulse rounded bg-neutral-900" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
