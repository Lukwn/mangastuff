import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Segmented, type SegmentOption } from '../../components/controls';
import { CoverGridSkeleton, EmptyState, LoadMore } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { BackLink } from '../../components/page-header';
import { COVER_GRID, TEXT_LINK, buttonClass } from '../../components/styles';
import type { FetchSourceMangaType, FilterChangeInput } from '../../graphql/generated/graphql';
import { BrowseMangaCard } from './browse-manga-card';
import { sourceCatalogQueryOptions, sourceFiltersQueryOptions, sourcesQueryOptions } from './browse-queries';
import { useBrowseSettings } from './browse-settings';
import { SearchForm } from './search-form';
import { countActiveFilters, hasInteractiveFilters } from './source-filter-utils';
import { SourceFiltersDialog } from './source-filters-dialog';
import { SourceIcon } from './source-icon';
import { dedupeById, languageLabel } from './source-utils';

/** Start loading the next page this far before the end of the grid. */
const LOAD_MORE_MARGIN = '800px';

type Mode = 'populares' | 'recientes';

/** One source's catalog: popular, latest, search, and native source filters with infinite scroll. */
export function SourcePage() {
  const { sourceId = '' } = useParams();
  return <SourceCatalog key={sourceId} sourceId={sourceId} />;
}

function SourceCatalog({ sourceId }: { sourceId: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('q')?.trim() ?? '';
  const mode: Mode = searchParams.get('modo') === 'recientes' ? 'recientes' : 'populares';

  const [appliedFilters, setAppliedFilters] = useState<FilterChangeInput[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const sources = useQuery(sourcesQueryOptions());
  const source = sources.data?.find((item) => item.id === sourceId);
  const filtersQuery = useQuery({ ...sourceFiltersQueryOptions(sourceId), enabled: source !== undefined });
  const setLastSourceId = useBrowseSettings((state) => state.setLastSourceId);
  useEffect(() => {
    if (source) setLastSourceId(source.id);
  }, [source, setLastSourceId]);

  const filterDefs = filtersQuery.data ?? [];
  const supportsFilters = hasInteractiveFilters(filterDefs);
  const activeFilterCount = countActiveFilters(appliedFilters);

  const hasSearchOrFilters = query !== '' || activeFilterCount > 0;
  const type: FetchSourceMangaType = hasSearchOrFilters
    ? 'SEARCH'
    : mode === 'recientes' && source?.supportsLatest
      ? 'LATEST'
      : 'POPULAR';
  const catalog = useInfiniteQuery({
    ...sourceCatalogQueryOptions(sourceId, type, query, appliedFilters),
    enabled: source !== undefined,
  });
  const mangas = useMemo(() => dedupeById(catalog.data?.pages.flatMap((page) => page.mangas) ?? []), [catalog.data]);

  // Infinite scroll: a sentinel after the grid requests the next page.
  const sentinelRef = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = catalog;
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: LOAD_MORE_MARGIN },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, mangas.length]);

  const setParams = (next: { modo?: Mode; q?: string }) =>
    setSearchParams(
      () => {
        const params = new URLSearchParams();
        if (next.q) params.set('q', next.q);
        // Kept while searching, so clearing the search returns to the same tab.
        if (next.modo === 'recientes') params.set('modo', 'recientes');
        return params;
      },
      { replace: true },
    );

  if (sources.isSuccess && !source) {
    return (
      <EmptyState icon="puzzle" title="Esta fuente no está instalada">
        <Link to="/browse" className={buttonClass()}>
          Volver a Explorar
        </Link>
      </EmptyState>
    );
  }

  const tabs: SegmentOption<Mode>[] = [{ value: 'populares', label: 'Populares' }];
  if (source?.supportsLatest) tabs.push({ value: 'recientes', label: 'Recientes' });

  return (
    <section className="space-y-6">
      <div>
        <BackLink to="/browse">Explorar</BackLink>
        {source && (
          <div className="mt-2 flex items-center gap-4">
            <SourceIcon name={source.displayName} iconUrl={source.iconUrl} size="size-14 sm:size-16" />
            <div className="min-w-0">
              <h1 className="truncate text-[1.75rem] leading-tight font-extrabold tracking-tight sm:text-4xl">
                {source.displayName}
              </h1>
              <p className="text-sm text-muted">{languageLabel(source.lang)}</p>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="max-sm:flex-1">
          <Segmented
            tabs
            label="Catálogo"
            options={tabs}
            value={hasSearchOrFilters ? null : type === 'LATEST' ? 'recientes' : 'populares'}
            onChange={(value) => {
              setAppliedFilters([]);
              setParams({ modo: value });
            }}
          />
        </div>
        {supportsFilters && (
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            className={buttonClass(activeFilterCount > 0 ? 'primary' : 'secondary')}
          >
            <Icon name="tune" className="size-4.5" />
            Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </button>
        )}
        <div className="w-full sm:w-auto sm:min-w-64 sm:flex-1">
          <SearchForm
            key={query}
            initialQuery={query}
            placeholder={source ? `Buscar en ${source.displayName}` : 'Buscar'}
            onSearch={(value) => setParams({ q: value, modo: mode })}
          />
        </div>
      </div>

      {hasSearchOrFilters && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          {[
            query && `Resultados de «${query}»`,
            activeFilterCount > 0 &&
              `${activeFilterCount} ${activeFilterCount === 1 ? 'filtro activo' : 'filtros activos'}`,
          ]
            .filter(Boolean)
            .join(' · ')}
          <button
            type="button"
            onClick={() => {
              setAppliedFilters([]);
              setParams({ modo: mode });
            }}
            className={TEXT_LINK}
          >
            Quitar todo
          </button>
        </p>
      )}

      {catalog.isError && mangas.length === 0 ? (
        <EmptyState icon="alert" title="La fuente no respondió" detail={catalog.error.message}>
          <button type="button" onClick={() => void catalog.refetch()} className={buttonClass()}>
            Reintentar
          </button>
        </EmptyState>
      ) : catalog.isPending ? (
        <CoverGridSkeleton label="Cargando catálogo" />
      ) : mangas.length === 0 ? (
        <EmptyState icon="search" title="Sin resultados" />
      ) : (
        <>
          <div className={COVER_GRID}>
            {mangas.map((manga) => (
              <BrowseMangaCard key={manga.id} manga={manga} />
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

      {filtersOpen && (
        <SourceFiltersDialog
          filters={filterDefs}
          initialChanges={appliedFilters}
          onApply={(changes) => {
            setAppliedFilters(changes);
            setFiltersOpen(false);
          }}
          onClose={() => setFiltersOpen(false)}
        />
      )}
    </section>
  );
}
