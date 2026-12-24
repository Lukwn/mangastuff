import { useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { FilterChip, Segmented } from '../../components/controls';
import { EmptyState, ErrorBanner } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { buttonClass, chipClass } from '../../components/styles';
import { MonthPage } from '../history/month-page';
import { useIssue } from '../issue/issue-queries';
import { categoriesQueryOptions, libraryMangasQueryOptions } from '../library/library-queries';
import { buildTabs } from '../library/library-utils';
import type { DiscoverMedia, DiscoverOrigin, DiscoverSort, DiscoverStatus } from './anilist-client';
import { BookShelf } from './book-shelf';
import { ContinueHero, ContinueHeroSkeleton } from './continue-hero';
import { DiscoverBecause } from './discover-because';
import { DiscoverCatalog } from './discover-catalog';
import { DiscoverGrid } from './discover-grid';
import { genresLabel, layoutDiscover } from './discover-layout';
import { DiscoverLead, DiscoverLeadSkeleton } from './discover-lead';
import { DiscoverLinks, type DiscoverTarget } from './discover-links';
import { DiscoverPopular } from './discover-popular';
import { DiscoverPreviewDialog } from './discover-preview-dialog';
import { HiddenMediaDialog } from './hidden-media-dialog';
import { discoverHomeQueryOptions } from './home-queries';
import { useHomeSettings } from './home-settings';
import { News } from './news';
import { useHiddenMedia, usePersonalShelves } from './recommendation-queries';
import { reasonLabel } from './recommender';
import {
  DISCOVER_GENRES,
  DISCOVER_TAGS,
  buildLibraryIndex,
  continueReadingMangas,
  findInLibrary,
  genreLabel,
  recentLibraryUpdates,
  topLibraryGenres,
} from './home-utils';
import { useCan } from '../../lib/permissions';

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

const NOTHING_HIDDEN: ReadonlyMap<number, string> = new Map();

/** With fewer, «Para ti» falls back to the genres of the library. */
const MIN_FOR_YOU = 4;

const NEWS_COUNT = 6;

export function HomePage() {
  const canInstall = useCan('INSTALL_EXTENSIONS');
  const mangas = useQuery(libraryMangasQueryOptions());
  const categories = useQuery(categoriesQueryOptions());
  const { origin, setOrigin } = useHomeSettings();
  const { status, issue } = useIssue();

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
  const libraryIndex = useMemo(() => buildLibraryIndex(libraryList), [libraryList]);
  const latest = useMemo(() => continueReadingMangas(libraryList, 1)[0], [libraryList]);
  const recentUpdates = useMemo(() => recentLibraryUpdates(libraryList, NEWS_COUNT), [libraryList]);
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
  // Both at once, so that nothing moves once it is on screen.
  const pending = discover.isPending || hidden === undefined || personal.isPending;
  const layout = useMemo(() => {
    const { forYou, because } = personal.shelves;
    return layoutDiscover({
      forYou:
        forYou.length >= MIN_FOR_YOU
          ? forYou
          : (discover.data?.recommended ?? []).map((media) => ({ media, reasons: [] })),
      because,
      trending: discover.data?.trending ?? [],
      newReleases: discover.data?.newReleases ?? [],
      isKnown: (media) => Boolean(hidden?.has(media.id) || findInLibrary(media, libraryIndex)),
    });
  }, [personal.shelves, discover.data, hidden, libraryIndex]);
  const moreReasons = useMemo(
    () => new Map(layout.more.map((item) => [item.media.id, reasonLabel(item.reasons)])),
    [layout.more],
  );
  const mixedOrigins = origin === 'ALL';
  const genresNote = (media: DiscoverMedia) => genresLabel(media, 2, mixedOrigins);

  const toggle = (value: string) => (previous: string[]) =>
    previous.includes(value) ? previous.filter((item) => item !== value) : [...previous, value];

  // What is above the section does not change, so its top can be reached before rendering.
  const discoverRef = useRef<HTMLElement>(null);
  const scrollToDiscover = () => {
    discoverRef.current?.scrollIntoView();
  };

  const resetDiscover = () => {
    setSelectedGenres([]);
    setSelectedTags([]);
    setStatusFilter('ALL');
    setCatalogSort(null);
    setGenresOpen(false);
    scrollToDiscover();
  };

  const openCatalog = ({ sort, status: state = 'ALL', genres = false }: DiscoverTarget) => {
    setStatusFilter(state);
    setCatalogSort(sort);
    setGenresOpen(genres);
    scrollToDiscover();
  };

  const genreCount = selectedGenres.length + selectedTags.length;

  return (
    <div className="space-y-20 sm:space-y-28">
      <h1 className="sr-only">Inicio</h1>
      {mangas.isPending && (
        <div>
          <ContinueHeroSkeleton />
        </div>
      )}
      {libraryList.length > 0 && (
        <div>
          {latest && <ContinueHero key={latest.id} manga={latest} />}
          <News
            mangas={recentUpdates}
            issue={issue && (status === 'new' || status === 'reading') ? { status, issue } : undefined}
          />
        </div>
      )}

      {mangas.isSuccess && libraryList.length === 0 && (
        <EmptyState
          title="Tu biblioteca está vacía"
          detail={
            canInstall
              ? 'Instala una extensión, busca un manga y añádelo. Desde aquí seguirás por donde lo dejaste.'
              : 'Busca un manga y añádelo. Desde aquí seguirás por donde lo dejaste. Las extensiones las instala quien administra el servidor.'
          }
        >
          <Link to="/browse" className={buttonClass('primary')}>
            Explorar fuentes
          </Link>
          {canInstall && (
            <Link to="/extensions" className={buttonClass()}>
              Ver extensiones
            </Link>
          )}
        </EmptyState>
      )}

      {libraryList.length > 0 && <BookShelf mangas={libraryList} tabs={libraryTabs} featuredId={latest?.id} />}
      {mangas.isSuccess && <MonthPage library={libraryList} />}

      {/* Not before the library: the front page would push it down. */}
      {!mangas.isPending && (
        <section
          ref={discoverRef}
          aria-labelledby="discover-heading"
          className="scroll-mt-(--page-top) space-y-10"
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-6">
              <h2 id="discover-heading" className="title mr-auto text-[5rem] sm:text-[7rem]">
                Descubrir
              </h2>
              <div className="w-full sm:w-auto">
                <Segmented label="Filtrar por origen" options={ORIGIN_OPTIONS} value={origin} onChange={setOrigin} />
              </div>
            </div>

            {catalogMode && (
              <>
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
                  <button type="button" onClick={resetDiscover} className={buttonClass('ghost', 'sm')}>
                    Volver a Descubrir
                  </button>
                </div>

                {(genresOpen || genreCount > 0) && (
                  <div className="space-y-4 panel p-4">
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
              </>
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
              onSelect={setSelected}
            />
          ) : pending ? (
            <DiscoverLeadSkeleton />
          ) : discover.isError ? (
            <ErrorBanner onRetry={() => void discover.refetch()}>
              No se pudieron cargar las sugerencias: {discover.error.message}
            </ErrorBanner>
          ) : (
            <div>
              {layout.lead && (
                <DiscoverLead
                  key={layout.lead.media.id}
                  media={layout.lead.media}
                  reasons={layout.lead.reasons}
                  genreLabels={topGenres.map(genreLabel)}
                  mixedOrigins={mixedOrigins}
                  onSelect={setSelected}
                />
              )}

              {layout.more.length > 0 && (
                <section aria-labelledby="more-heading" className="mt-8 space-y-5 md:mt-14 md:space-y-6">
                  <h3 id="more-heading" className="title text-[2.6rem] md:text-[clamp(2.6rem,2.9vw,4.6rem)]">
                    Más para ti
                  </h3>
                  <DiscoverGrid
                    items={layout.more.map((item) => item.media)}
                    noteOf={(media) => moreReasons.get(media.id) || null}
                    onSelect={setSelected}
                  />
                </section>
              )}

              <DiscoverBecause
                shelves={layout.because}
                mangas={libraryList}
                className="mt-16 md:mt-20 min-[106.25rem]:mt-32"
                onSelect={setSelected}
              />

              <DiscoverPopular
                items={layout.popular}
                mixedOrigins={mixedOrigins}
                className="mt-16 md:mt-20 min-[106.25rem]:mt-32"
                onSelect={setSelected}
                onSeeAll={() => openCatalog({ sort: 'TRENDING' })}
              />

              {layout.newReleases.length > 0 && (
                <section aria-labelledby="new-heading" className="mt-16 space-y-6 md:mt-28 md:space-y-9">
                  <h3 id="new-heading" className="title text-[4rem] md:text-[clamp(4rem,6.5vw,10rem)]">
                    Recién estrenados
                  </h3>
                  <DiscoverGrid
                    items={layout.newReleases}
                    noteOf={genresNote}
                    className="grid-cols-2 md:grid-cols-6"
                    onSelect={setSelected}
                  />
                </section>
              )}

              <DiscoverLinks className="mt-16 md:mt-28" onOpen={openCatalog} />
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
      )}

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
