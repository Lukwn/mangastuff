import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { SearchForm } from '../browse/search-form';
import { categoriesQueryOptions, libraryMangasQueryOptions } from '../library/library-queries';
import { type LibraryManga, buildTabs, categoryIdsOf } from '../library/library-utils';
import { MangaCard } from '../library/manga-card';
import type { DiscoverMedia, DiscoverOrigin, DiscoverSort, DiscoverStatus } from './anilist-client';
import { DiscoverPreviewDialog } from './discover-preview-dialog';
import { DiscoverCard, DiscoverShelf } from './discover-shelf';
import { FilterChip } from './filter-chip';
import { HiddenMediaDialog } from './hidden-media-dialog';
import { discoverBrowseQueryOptions, discoverHomeQueryOptions } from './home-queries';
import { useHomeSettings } from './home-settings';
import { useHiddenMedia, usePersonalShelves } from './recommendation-queries';
import { reasonLabel } from './recommender';
import {
  DISCOVER_GENRES,
  DISCOVER_TAGS,
  buildLibraryIndex,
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

const STATUS_OPTIONS: { value: DiscoverStatus; label: string }[] = [
  { value: 'ALL', label: 'Cualquier estado' },
  { value: 'RELEASING', label: 'En emisión' },
  { value: 'FINISHED', label: 'Finalizado' },
];

const SORT_OPTIONS: { value: DiscoverSort; label: string }[] = [
  { value: 'TRENDING', label: 'En tendencia' },
  { value: 'NEW', label: 'Nuevos estrenos' },
  { value: 'POPULAR', label: 'Populares' },
  { value: 'SCORE', label: 'Mejor valorados' },
];

const NOTHING_HIDDEN: ReadonlyMap<number, string> = new Map();

/** With fewer, «Para ti» falls back to the genres of the library. */
const MIN_FOR_YOU = 4;

const CATALOG_GRID =
  'grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] sm:gap-x-3 sm:gap-y-5';

export function HomePage() {
  const navigate = useNavigate();
  const mangas = useQuery(libraryMangasQueryOptions());
  const categories = useQuery(categoriesQueryOptions());
  const { origin, setOrigin } = useHomeSettings();

  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<DiscoverStatus>('ALL');
  const [genresOpen, setGenresOpen] = useState(false);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const [catalogSort, setCatalogSort] = useState<DiscoverSort | null>(null);
  const [selected, setSelected] = useState<DiscoverMedia | null>(null);

  const libraryList = useMemo(() => mangas.data ?? [], [mangas.data]);
  const libraryTabs = useMemo(
    () => (categories.data && mangas.data ? buildTabs(categories.data, mangas.data) : []),
    [categories.data, mangas.data],
  );
  const filteredLibrary = useMemo(
    () =>
      selectedCategoryId === null
        ? libraryList
        : libraryList.filter((manga) => categoryIdsOf(manga).includes(selectedCategoryId)),
    [libraryList, selectedCategoryId],
  );

  const libraryIndex = useMemo(() => buildLibraryIndex(libraryList), [libraryList]);
  const continueReading = useMemo(() => continueReadingMangas(filteredLibrary), [filteredLibrary]);
  const recentUpdates = useMemo(() => recentLibraryUpdates(filteredLibrary), [filteredLibrary]);
  // AniList requires every genre given, so more than two leaves almost nothing.
  const topGenres = useMemo(() => topLibraryGenres(libraryList, 2), [libraryList]);
  const hiddenQuery = useHiddenMedia();
  const hidden = hiddenQuery.data ?? (hiddenQuery.isError ? NOTHING_HIDDEN : undefined);

  const hasDiscoverFilters = selectedGenres.length > 0 || selectedTags.length > 0 || statusFilter !== 'ALL';
  const catalogMode = catalogSort !== null || hasDiscoverFilters;
  const activeSort: DiscoverSort = catalogSort ?? 'TRENDING';

  const discover = useQuery(
    discoverHomeQueryOptions({
      origin,
      genres: topGenres,
      enabled: !mangas.isPending && !catalogMode,
    }),
  );

  const personal = usePersonalShelves({
    mangas: libraryList,
    libraryIndex,
    hidden,
    origin,
    enabled: !catalogMode,
  });
  const forYou = personal.shelves.forYou;
  const forYouMedia = useMemo(() => forYou.map((item) => item.media), [forYou]);
  const reasons = useMemo(
    () => new Map(forYou.map((item) => [item.media.id, reasonLabel(item.reasons)])),
    [forYou],
  );

  // Every shelf without what the user said is not interesting.
  const shelves = useMemo(() => {
    const visible = (items: readonly DiscoverMedia[] | undefined) =>
      (items ?? []).filter((item) => !hidden?.has(item.id));
    return {
      trending: visible(discover.data?.trending),
      newReleases: visible(discover.data?.newReleases),
      popularReleasing: visible(discover.data?.popularReleasing),
      topRated: visible(discover.data?.topRated),
      byGenre: visible(discover.data?.recommended).filter((item) => !findInLibrary(item, libraryIndex)),
    };
  }, [discover.data, hidden, libraryIndex]);
  const featured = shelves.trending.find((item) => item.bannerImage) ?? shelves.trending[0] ?? null;

  const toggle = (value: string) => (previous: string[]) =>
    previous.includes(value) ? previous.filter((item) => item !== value) : [...previous, value];

  const resetDiscover = () => {
    setSelectedGenres([]);
    setSelectedTags([]);
    setStatusFilter('ALL');
    setCatalogSort(null);
  };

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

      {libraryList.length > 0 && (
        <div className="space-y-5">
          {libraryTabs.length > 1 && (
            <div
              role="group"
              aria-label="Filtrar biblioteca por categoría"
              className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4"
            >
              <FilterChip active={selectedCategoryId === null} onClick={() => setSelectedCategoryId(null)}>
                Todas
              </FilterChip>
              {libraryTabs.map((tab) => (
                <FilterChip
                  key={tab.id}
                  active={selectedCategoryId === tab.id}
                  onClick={() => setSelectedCategoryId(tab.id)}
                >
                  {`${tab.name} (${tab.count})`}
                </FilterChip>
              ))}
            </div>
          )}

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

          {selectedCategoryId !== null && continueReading.length === 0 && recentUpdates.length === 0 && (
            <p className="text-sm text-neutral-500">
              No hay lecturas recientes ni capítulos sin leer en esta categoría.{' '}
              <Link to={`/library?categoria=${selectedCategoryId}`} className="underline hover:text-white">
                Ver en Biblioteca
              </Link>
            </p>
          )}
        </div>
      )}

      <section aria-labelledby="discover-heading" className="space-y-5">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="discover-heading" className="mr-auto text-xl font-semibold tracking-tight">
              Descubrir
            </h2>
            <div role="group" aria-label="Filtrar por origen" className="flex flex-wrap gap-1.5">
              {ORIGIN_OPTIONS.map((option) => (
                <FilterChip key={option.value} active={origin === option.value} onClick={() => setOrigin(option.value)}>
                  {option.label}
                </FilterChip>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-1.5">
              {STATUS_OPTIONS.map((option) => (
                <FilterChip
                  key={option.value}
                  active={statusFilter === option.value}
                  onClick={() => setStatusFilter(option.value)}
                >
                  {option.label}
                </FilterChip>
              ))}
            </div>
            <button
              type="button"
              aria-expanded={genresOpen}
              onClick={() => setGenresOpen((open) => !open)}
              className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                selectedGenres.length + selectedTags.length > 0 || genresOpen
                  ? 'border-neutral-400 bg-neutral-900 text-white'
                  : 'border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-white'
              }`}
            >
              Géneros y temas
              {selectedGenres.length + selectedTags.length > 0
                ? ` (${selectedGenres.length + selectedTags.length})`
                : ''}
            </button>
            {catalogMode && (
              <button
                type="button"
                onClick={resetDiscover}
                className="text-xs text-neutral-400 underline hover:text-white"
              >
                Volver a carriles
              </button>
            )}
          </div>

          {(genresOpen || selectedGenres.length + selectedTags.length > 0) && (
            <div className="space-y-2.5 rounded-lg border border-neutral-900 bg-neutral-950/60 p-2.5">
              <div role="group" aria-label="Filtrar por género" className="flex flex-wrap gap-1.5">
                {DISCOVER_GENRES.map((genre) => (
                  <FilterChip
                    key={genre}
                    active={selectedGenres.includes(genre)}
                    onClick={() => setSelectedGenres(toggle(genre))}
                  >
                    {genreLabel(genre)}
                  </FilterChip>
                ))}
              </div>
              <div
                role="group"
                aria-label="Filtrar por tema"
                className="flex flex-wrap gap-1.5 border-t border-neutral-900 pt-2.5"
              >
                {DISCOVER_TAGS.map(({ tag, label }) => (
                  <FilterChip
                    key={tag}
                    active={selectedTags.includes(tag)}
                    onClick={() => setSelectedTags(toggle(tag))}
                  >
                    {label}
                  </FilterChip>
                ))}
              </div>
            </div>
          )}
        </div>

        {catalogMode ? (
          <DiscoverCatalog
            origin={origin}
            genres={selectedGenres}
            tags={selectedTags}
            status={statusFilter}
            sort={activeSort}
            libraryIndex={libraryIndex}
            hidden={hidden}
            onChangeSort={setCatalogSort}
            onReset={resetDiscover}
            onSelect={setSelected}
          />
        ) : discover.isPending ? (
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
                libraryMatch={findInLibrary(featured, libraryIndex)}
                onOpenPreview={() => setSelected(featured)}
              />
            )}

            {forYou.length >= MIN_FOR_YOU ? (
              <DiscoverShelf
                title="Para ti"
                subtitle="Por lo que lees últimamente"
                items={forYouMedia}
                originFilter={origin}
                libraryIndex={libraryIndex}
                noteOf={(media) => reasons.get(media.id)}
                onSelect={setSelected}
              />
            ) : (
              !personal.isPending &&
              topGenres.length > 0 && (
                <DiscoverShelf
                  title="Para ti"
                  subtitle={`Por los géneros de tu biblioteca: ${topGenres.map(genreLabel).join(' y ')}`}
                  items={shelves.byGenre}
                  originFilter={origin}
                  libraryIndex={libraryIndex}
                  onSelect={setSelected}
                />
              )
            )}

            {personal.shelves.because.map((shelf) => (
              <DiscoverShelf
                key={shelf.title}
                title={`Porque lees ${shelf.title}`}
                items={shelf.items}
                originFilter={origin}
                libraryIndex={libraryIndex}
                onSelect={setSelected}
              />
            ))}

            <DiscoverShelf
              title="En tendencia"
              items={shelves.trending}
              originFilter={origin}
              libraryIndex={libraryIndex}
              onSeeAll={() => setCatalogSort('TRENDING')}
              onSelect={setSelected}
            />

            <DiscoverShelf
              title="Nuevos estrenos"
              items={shelves.newReleases}
              originFilter={origin}
              libraryIndex={libraryIndex}
              onSeeAll={() => setCatalogSort('NEW')}
              onSelect={setSelected}
            />

            <DiscoverShelf
              title="Populares en emisión"
              items={shelves.popularReleasing}
              originFilter={origin}
              libraryIndex={libraryIndex}
              onSeeAll={() => {
                setStatusFilter('RELEASING');
                setCatalogSort('POPULAR');
              }}
              onSelect={setSelected}
            />

            <DiscoverShelf
              title="Mejor valorados"
              items={shelves.topRated}
              originFilter={origin}
              libraryIndex={libraryIndex}
              onSeeAll={() => setCatalogSort('SCORE')}
              onSelect={setSelected}
            />
          </div>
        )}

        {hidden && hidden.size > 0 && (
          <button
            type="button"
            onClick={() => setHiddenOpen(true)}
            className="text-sm text-neutral-500 underline hover:text-white"
          >
            No me interesan ({hidden.size})
          </button>
        )}
      </section>

      {hiddenOpen && hidden && <HiddenMediaDialog hidden={hidden} onClose={() => setHiddenOpen(false)} />}

      {selected && (
        <DiscoverPreviewDialog
          key={selected.id}
          media={selected}
          libraryMatch={findInLibrary(selected, libraryIndex)}
          onSelectMedia={(next) => setSelected(next)}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function DiscoverCatalog({
  origin,
  genres,
  tags,
  status,
  sort,
  libraryIndex,
  hidden,
  onChangeSort,
  onReset,
  onSelect,
}: {
  origin: DiscoverOrigin;
  genres: readonly string[];
  tags: readonly string[];
  status: DiscoverStatus;
  sort: DiscoverSort;
  libraryIndex: ReadonlyMap<string, LibraryManga>;
  hidden: ReadonlyMap<number, string> | undefined;
  onChangeSort: (sort: DiscoverSort) => void;
  onReset: () => void;
  onSelect: (media: DiscoverMedia) => void;
}) {
  const catalog = useInfiniteQuery(
    discoverBrowseQueryOptions({ origin, genres, tags, status, sort, enabled: true }),
  );

  const items = useMemo(() => {
    const seen = new Set<number>();
    const result: DiscoverMedia[] = [];
    for (const page of catalog.data?.pages ?? []) {
      for (const item of page.items) {
        if (seen.has(item.id) || hidden?.has(item.id)) continue;
        seen.add(item.id);
        result.push(item);
      }
    }
    return result;
  }, [catalog.data, hidden]);

  const sentinelRef = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = catalog;
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: '600px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <label htmlFor="discover-sort" className="text-xs text-neutral-500">
            Ordenar
          </label>
          <select
            id="discover-sort"
            value={sort}
            onChange={(event) => onChangeSort(event.target.value as DiscoverSort)}
            className="rounded-md border border-neutral-800 bg-neutral-950 px-2.5 py-1.5 text-sm"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <button type="button" onClick={onReset} className="text-sm text-neutral-400 hover:text-white">
          Quitar filtros
        </button>
      </div>

      {catalog.isPending ? (
        <div className={CATALOG_GRID} aria-busy="true" aria-label="Cargando catálogo">
          {Array.from({ length: 12 }, (_, index) => (
            <div key={index} className="space-y-2">
              <div className="aspect-[2/3] animate-pulse rounded-lg bg-neutral-900" />
              <div className="h-3 w-3/4 animate-pulse rounded bg-neutral-900" />
            </div>
          ))}
        </div>
      ) : catalog.isError && items.length === 0 ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-lg border border-red-900/60 bg-red-950/30 px-4 py-3 text-sm text-red-300"
        >
          <span className="mr-auto">No se pudo cargar el catálogo: {catalog.error.message}</span>
          <button
            type="button"
            onClick={() => void catalog.refetch()}
            className="rounded-md bg-neutral-800 px-3 py-1.5 text-neutral-100 hover:bg-neutral-700"
          >
            Reintentar
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="py-12 text-center text-sm text-neutral-500">
          Ningún manga coincide con estos filtros.
        </p>
      ) : (
        <>
          <div className={CATALOG_GRID}>
            {items.map((media) => (
              <DiscoverCard
                key={media.id}
                media={media}
                showOriginBadge={origin === 'ALL' && (media.countryOfOrigin === 'KR' || media.countryOfOrigin === 'CN')}
                inLibrary={Boolean(findInLibrary(media, libraryIndex))}
                onSelect={onSelect}
              />
            ))}
          </div>
          <div ref={sentinelRef} className="flex justify-center py-6 text-sm text-neutral-500">
            {catalog.isFetchNextPageError ? (
              <button
                type="button"
                onClick={() => void fetchNextPage()}
                className="rounded-md bg-neutral-800 px-4 py-2 text-neutral-100 hover:bg-neutral-700"
              >
                Error al cargar más · Reintentar
              </button>
            ) : isFetchingNextPage ? (
              'Cargando más…'
            ) : hasNextPage ? (
              <button type="button" onClick={() => void fetchNextPage()} className="underline hover:text-white">
                Cargar más
              </button>
            ) : (
              'No hay más resultados.'
            )}
          </div>
        </>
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
      <ul className="no-scrollbar -mx-4 flex snap-x snap-proximity scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-2 sm:gap-3">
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
