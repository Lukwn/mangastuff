import { type InfiniteData, type QueryClient, infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import {
  FetchSourceMangaDocument,
  type FetchSourceMangaMutation,
  type FetchSourceMangaType,
  type FilterChangeInput,
  SourceFiltersDocument,
  type SourceFiltersQuery,
  SourcesDocument,
} from '../../graphql/generated/graphql';
import { createLimiter } from '../../lib/concurrency';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';

export type SourcePage = NonNullable<FetchSourceMangaMutation['fetchSourceManga']>;
export type SourceManga = SourcePage['mangas'][number];
export type SourceFilter = SourceFiltersQuery['source']['filters'][number];

/** Installed sources (Suwayomi's DB only). */
export const sourcesQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.sources,
    queryFn: async ({ signal }) => (await execute(SourcesDocument, undefined, { signal })).sources.nodes,
    staleTime: 5 * 60_000,
  });

/** Native filter definitions declared by a source extension. */
export const sourceFiltersQueryOptions = (sourceId: string) =>
  queryOptions({
    queryKey: queryKeys.sourceFilters(sourceId),
    queryFn: async ({ signal }) => (await execute(SourceFiltersDocument, { id: sourceId }, { signal })).source.filters,
    staleTime: 10 * 60_000,
  });

/** Catalog pages are remote scrapes: keep them a while instead of re-scraping. */
const CATALOG_STALE_MS = 5 * 60_000;
const CATALOG_GC_MS = 15 * 60_000;

async function fetchSourcePage(
  sourceId: string,
  type: FetchSourceMangaType,
  page: number,
  query: string,
  filters: readonly FilterChangeInput[] | undefined,
  signal: AbortSignal,
): Promise<SourcePage> {
  const { fetchSourceManga } = await execute(
    FetchSourceMangaDocument,
    {
      source: sourceId,
      type,
      page,
      query: type === 'SEARCH' ? query : null,
      filters: filters && filters.length > 0 ? [...filters] : null,
    },
    { signal },
  );
  if (!fetchSourceManga) throw new Error('La fuente no devolvió resultados.');
  return fetchSourceManga;
}

/**
 * A source's catalog (popular / latest / search), page by page. Backed by the
 * `fetchSourceManga` mutation, which scrapes the source but is idempotent, so it is
 * modelled as a cached infinite query.
 */
export function sourceCatalogQueryOptions(
  sourceId: string,
  type: FetchSourceMangaType,
  query: string,
  filters?: readonly FilterChangeInput[],
) {
  const filtersKey = filters && filters.length > 0 ? JSON.stringify(filters) : '';
  return infiniteQueryOptions({
    queryKey: queryKeys.sourceManga(sourceId, type, query, filtersKey),
    queryFn: ({ pageParam, signal }) => fetchSourcePage(sourceId, type, pageParam, query, filters, signal),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.hasNextPage ? pages.length + 1 : undefined),
    staleTime: CATALOG_STALE_MS,
    gcTime: CATALOG_GC_MS,
  });
}

/** At most this many sources are scraped at once by the global search. */
const GLOBAL_SEARCH_CONCURRENCY = 4;
const globalSearchLimiter = createLimiter(GLOBAL_SEARCH_CONCURRENCY);

/** First results page of one source for the global search (rate-limited). */
export function sourceSearchPreviewQueryOptions(sourceId: string, query: string) {
  return queryOptions({
    // Own key under the catalog root: a plain query must not share a key with the
    // infinite catalog query.
    queryKey: [...queryKeys.sourceManga(sourceId, 'SEARCH', query), 'preview'] as const,
    queryFn: ({ signal }) =>
      globalSearchLimiter(() => fetchSourcePage(sourceId, 'SEARCH', 1, query, undefined, signal), signal),
    staleTime: CATALOG_STALE_MS,
    gcTime: CATALOG_GC_MS,
    retry: false,
  });
}

/**
 * Keeps "in library" badges right in cached catalog pages after adding / removing a
 * manga, without re-scraping any source.
 */
export function setInLibraryInCatalogs(queryClient: QueryClient, mangaId: number, inLibrary: boolean) {
  const patchPage = (page: SourcePage): SourcePage => ({
    ...page,
    mangas: page.mangas.map((manga) => (manga.id === mangaId ? { ...manga, inLibrary } : manga)),
  });
  queryClient.setQueriesData<InfiniteData<SourcePage> | SourcePage>(
    { queryKey: queryKeys.sourceMangaRoot },
    (data) => {
      if (!data) return data;
      return 'pages' in data ? { ...data, pages: data.pages.map(patchPage) } : patchPage(data);
    },
  );
}
