import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import type { FetchSourceMangaType, FilterChangeInput } from '../../graphql/generated/graphql';
import { BrowseMangaCard } from './browse-manga-card';
import { sourceCatalogQueryOptions, sourceFiltersQueryOptions, sourcesQueryOptions } from './browse-queries';
import { useBrowseSettings } from './browse-settings';
import { SearchForm } from './search-form';
import { countActiveFilters, hasInteractiveFilters } from './source-filter-utils';
import { SourceFiltersDialog } from './source-filters-dialog';
import { SourceIcon } from './source-icon';
import { dedupeById, languageLabel } from './source-utils';

const GRID =
  'grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] sm:gap-x-3 sm:gap-y-5';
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
      <div className="space-y-3 py-16 text-center text-sm text-neutral-400">
        <p>Esta fuente no está instalada.</p>
        <Link to="/browse" className="text-neutral-100 underline">
          Volver a Explorar
        </Link>
      </div>
    );
  }

  return (
    <section className="space-y-5">
      <Link to="/browse" className="text-sm text-neutral-400 hover:text-white">
        ← Explorar
      </Link>
      {source && (
        <div className="flex items-center gap-3">
          <SourceIcon name={source.displayName} iconUrl={source.iconUrl} size="size-12" />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{source.displayName}</h1>
            <p className="text-sm text-neutral-500">{languageLabel(source.lang)}</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <div role="tablist" aria-label="Catálogo" className="flex gap-1 rounded-lg bg-neutral-900 p-1 text-sm">
          <Tab
            selected={!hasSearchOrFilters && type === 'POPULAR'}
            onClick={() => {
              setAppliedFilters([]);
              setParams({ modo: 'populares' });
            }}
          >
            Populares
          </Tab>
          {source?.supportsLatest && (
            <Tab
              selected={!hasSearchOrFilters && type === 'LATEST'}
              onClick={() => {
                setAppliedFilters([]);
                setParams({ modo: 'recientes' });
              }}
            >
              Recientes
            </Tab>
          )}
        </div>
        {supportsFilters && (
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            className={`rounded-md border px-3 py-2 text-sm transition-colors ${
              activeFilterCount > 0
                ? 'border-neutral-200 bg-neutral-100 font-medium text-black'
                : 'border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-white'
            }`}
          >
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

      {(query || activeFilterCount > 0) && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-neutral-400">
          {query && <span>Resultados de «{query}»</span>}
          {query && activeFilterCount > 0 && <span aria-hidden="true">·</span>}
          {activeFilterCount > 0 && (
            <span>
              {activeFilterCount} {activeFilterCount === 1 ? 'filtro activo' : 'filtros activos'}
            </span>
          )}
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => {
              setAppliedFilters([]);
              setParams({ modo: mode });
            }}
            className="text-neutral-100 underline"
          >
            quitar todo
          </button>
        </p>
      )}

      {catalog.isError && mangas.length === 0 ? (
        <div className="space-y-3 py-12 text-center text-sm text-neutral-400">
          <p>La fuente no respondió.</p>
          <p className="text-xs text-neutral-600">{catalog.error.message}</p>
          <button
            type="button"
            onClick={() => void catalog.refetch()}
            className="rounded-md bg-neutral-800 px-4 py-2 text-neutral-100 hover:bg-neutral-700"
          >
            Reintentar
          </button>
        </div>
      ) : catalog.isPending ? (
        <div className={GRID} aria-busy="true" aria-label="Cargando catálogo">
          {Array.from({ length: 12 }, (_, index) => (
            <div key={index} className="space-y-2">
              <div className="aspect-[2/3] animate-pulse rounded-lg bg-neutral-900" />
              <div className="h-3 w-3/4 animate-pulse rounded bg-neutral-900" />
            </div>
          ))}
        </div>
      ) : mangas.length === 0 ? (
        <p className="py-12 text-center text-sm text-neutral-500">Sin resultados.</p>
      ) : (
        <>
          <div className={GRID}>
            {mangas.map((manga) => (
              <BrowseMangaCard key={manga.id} manga={manga} />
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

      {filtersOpen && (
        <SourceFiltersDialog
          open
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

function Tab({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={`rounded-md px-3 py-1.5 transition-colors ${
        selected ? 'bg-neutral-700 text-white' : 'text-neutral-400 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}
