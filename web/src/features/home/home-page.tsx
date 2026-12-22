import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { FilterChip, Segmented } from '../../components/controls';
import { CoverGridSkeleton, EmptyState, ErrorBanner, LoadMore, ShelfSkeleton } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { MangaCover } from '../../components/manga-cover';
import { SectionTitle } from '../../components/page-header';
import { Shelf } from '../../components/shelf';
import { COVER_GRID, SHELF_ITEM, TEXT_LINK, buttonClass, chipClass } from '../../components/styles';
import { relativeDay } from '../../lib/relative-day';
import { SearchForm } from '../browse/search-form';
import { categoriesQueryOptions, libraryMangasQueryOptions } from '../library/library-queries';
import { type LibraryManga, buildTabs, categoryIdsOf } from '../library/library-utils';
import { MangaCard } from '../library/manga-card';
import type { DiscoverMedia, DiscoverOrigin, DiscoverSort, DiscoverStatus } from './anilist-client';
import { ContinueHero } from './continue-hero';
import { DiscoverPreviewDialog } from './discover-preview-dialog';
import { DiscoverCard, DiscoverShelf } from './discover-shelf';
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

  const latest = useMemo(() => continueReadingMangas(libraryList, 1)[0], [libraryList]);
  // The latest one has the whole top of the page: here, only when filtering.
  const alsoReading = selectedCategoryId === null ? continueReading.filter((manga) => manga !== latest) : continueReading;
  const genreCount = selectedGenres.length + selectedTags.length;

  return (
    <div className="space-y-8 sm:space-y-10">
      <h1 className="sr-only">Inicio</h1>
      {latest && <ContinueHero manga={latest} />}

      <div className="lg:hidden">
        <SearchForm
          initialQuery=""
          placeholder="Buscar manga en tus extensiones"
          onSearch={(value) => {
            if (value) void navigate(`/browse/search?q=${encodeURIComponent(value)}`);
          }}
        />
      </div>

      {mangas.isSuccess && libraryList.length === 0 && (
        <EmptyState
          icon="library"
          title="Tu biblioteca está vacía"
          detail="Instala una extensión, busca un manga y añádelo. Desde aquí seguirás por donde lo dejaste."
        >
          <Link to="/browse" className={buttonClass('primary')}>
            Explorar fuentes
          </Link>
          <Link to="/extensions" className={buttonClass()}>
            Ver extensiones
          </Link>
        </EmptyState>
      )}

      {libraryList.length > 0 && (
        <div className="space-y-7">
          {libraryTabs.length > 1 && (
            <div
              role="group"
              aria-label="Filtrar biblioteca por categoría"
              className="bleed no-scrollbar flex gap-2 overflow-x-auto"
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
                  {tab.name}
                  <span className="opacity-60 tabular-nums">{tab.count}</span>
                </FilterChip>
              ))}
            </div>
          )}

          {alsoReading.length > 0 && (
            <LibraryRail
              title="Seguir leyendo"
              mangas={alsoReading}
              noteOf={(manga) => {
                const chapter = manga.latestReadChapter?.chapterNumber ?? -1;
                return chapter >= 0 ? `Vas por el ${chapter}` : undefined;
              }}
              action={
                <Link to="/history" className={buttonClass('ghost', 'sm', '-mr-2')}>
                  Historial
                  <Icon name="right" className="size-4" />
                </Link>
              }
            />
          )}

          {recentUpdates.length > 0 && (
            <LibraryRail
              title="Novedades en tu biblioteca"
              mangas={recentUpdates}
              noteOf={(manga) => {
                const uploaded = Number(manga.latestUploadedChapter?.uploadDate ?? 0);
                return uploaded > 0 ? relativeDay(uploaded) : undefined;
              }}
            />
          )}

          {selectedCategoryId !== null && alsoReading.length === 0 && recentUpdates.length === 0 && (
            <p className="text-sm text-muted">
              No hay lecturas recientes ni capítulos sin leer en esta categoría.{' '}
              <Link to={`/library?categoria=${selectedCategoryId}`} className={TEXT_LINK}>
                Ver en Biblioteca
              </Link>
            </p>
          )}
        </div>
      )}

      <section aria-labelledby="discover-heading" className="space-y-7 border-t border-line pt-8">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <h2 id="discover-heading" className="mr-auto text-2xl font-extrabold tracking-tight sm:text-3xl">
              Descubrir
            </h2>
            <div className="w-full sm:w-auto">
              <Segmented label="Filtrar por origen" options={ORIGIN_OPTIONS} value={origin} onChange={setOrigin} />
            </div>
          </div>

          <div className="bleed no-scrollbar flex items-center gap-2 overflow-x-auto">
            <div role="group" aria-label="Filtrar por estado" className="flex gap-2">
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
              className={chipClass(genreCount > 0)}
            >
              <Icon name="tune" className="size-4" />
              Géneros y temas
              {genreCount > 0 && ` (${genreCount})`}
            </button>
            {catalogMode && (
              <button type="button" onClick={resetDiscover} className={buttonClass('ghost', 'sm')}>
                Volver a carriles
              </button>
            )}
          </div>

          {(genresOpen || genreCount > 0) && (
            <div className="space-y-4 rounded-2xl bg-surface p-4">
              <div role="group" aria-label="Filtrar por género" className="flex flex-wrap gap-2">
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
              <div role="group" aria-label="Filtrar por tema" className="flex flex-wrap gap-2 border-t border-line pt-4">
                {DISCOVER_TAGS.map(({ tag, label }) => (
                  <FilterChip key={tag} active={selectedTags.includes(tag)} onClick={() => setSelectedTags(toggle(tag))}>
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
          <ErrorBanner onRetry={() => void discover.refetch()}>
            No se pudieron cargar las sugerencias: {discover.error.message}
          </ErrorBanner>
        ) : (
          <div className="space-y-9">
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
            className={buttonClass('ghost', 'sm', '-ml-3')}
          >
            <Icon name="eyeOff" className="size-4" />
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <select
          aria-label="Ordenar"
          value={sort}
          onChange={(event) => onChangeSort(event.target.value as DiscoverSort)}
          className="field select w-auto"
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <button type="button" onClick={onReset} className={buttonClass('ghost', 'sm')}>
          <Icon name="close" className="size-4" />
          Quitar filtros
        </button>
      </div>

      {catalog.isPending ? (
        <CoverGridSkeleton label="Cargando catálogo" />
      ) : catalog.isError && items.length === 0 ? (
        <ErrorBanner onRetry={() => void catalog.refetch()}>
          No se pudo cargar el catálogo: {catalog.error.message}
        </ErrorBanner>
      ) : items.length === 0 ? (
        <EmptyState icon="search" title="Ningún manga coincide con estos filtros" />
      ) : (
        <>
          <div className={COVER_GRID}>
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
          <div ref={sentinelRef} className="flex justify-center py-6">
            <LoadMore
              hasNextPage={hasNextPage}
              isFetching={isFetchingNextPage}
              isError={catalog.isFetchNextPageError}
              onLoad={() => void fetchNextPage()}
            />
          </div>
        </>
      )}
    </div>
  );
}

function LibraryRail({
  title,
  mangas,
  noteOf,
  action,
}: {
  title: string;
  mangas: readonly LibraryManga[];
  noteOf: (manga: LibraryManga) => string | undefined;
  action?: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="space-y-3">
      <SectionTitle action={action}>{title}</SectionTitle>
      <Shelf>
        {mangas.map((manga) => (
          <li key={manga.id} className={SHELF_ITEM}>
            <MangaCard manga={manga} note={noteOf(manga)} />
          </li>
        ))}
      </Shelf>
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
  const image = media.bannerImage ?? media.coverImage.extraLarge;
  const details = [originLabel(media.countryOfOrigin), ...media.genres.slice(0, 3).map(genreLabel)].filter(Boolean);

  return (
    <article className="relative isolate flex min-h-72 items-end overflow-hidden rounded-2xl bg-surface sm:min-h-80">
      {image && (
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <img src={image} alt="" loading="lazy" className="h-full w-full object-cover object-[50%_25%]" />
          <div className="absolute inset-0 bg-linear-to-t from-ground via-ground/75 to-ground/10 sm:bg-linear-to-r sm:from-ground sm:from-15% sm:via-ground/85 sm:via-55% sm:to-ground/10" />
        </div>
      )}
      <div className="flex w-full items-end gap-4 p-4 pt-28 sm:gap-7 sm:p-7">
        <button
          type="button"
          onClick={onOpenPreview}
          aria-label={`Ver detalles de ${title}`}
          className="group w-24 shrink-0 rounded-cover max-sm:self-start sm:w-40"
        >
          <MangaCover title={title} thumbnailUrl={media.coverImage.extraLarge ?? media.coverImage.large} />
        </button>
        <div className="min-w-0 max-w-2xl flex-1 space-y-2.5">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] font-medium text-soft">
            {media.averageScore !== null && (
              <span className="flex items-center gap-1 font-bold text-obi">
                <Icon name="star" filled className="size-3.5" />
                {media.averageScore}%
              </span>
            )}
            {details.join(' · ')}
          </p>
          <h3 className="line-clamp-2 pb-[0.1em] text-2xl leading-tight font-extrabold tracking-tight sm:text-4xl">{title}</h3>
          {synopsis && <p className="line-clamp-2 text-sm leading-relaxed text-soft sm:line-clamp-3">{synopsis}</p>}
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="button" onClick={onOpenPreview} className={buttonClass('primary')}>
              Ver detalles
            </button>
            {libraryMatch ? (
              <Link to={`/manga/${libraryMatch.id}`} className={buttonClass('glass')}>
                Abrir en biblioteca
              </Link>
            ) : (
              <Link
                to={`/browse/search?q=${encodeURIComponent(primarySearch)}`}
                state={{ altTitles }}
                className={buttonClass('glass')}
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
    <div className="space-y-9" aria-busy="true" aria-label="Cargando sugerencias">
      <div className="skeleton h-72 rounded-2xl sm:h-80" />
      {Array.from({ length: 2 }, (_, shelf) => (
        <div key={shelf} className="space-y-4">
          <div className="skeleton h-5 w-40 rounded-full" />
          <ShelfSkeleton />
        </div>
      ))}
    </div>
  );
}
