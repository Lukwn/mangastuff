import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { CoverGridSkeleton, EmptyState, ErrorBanner, LoadMore } from '../../components/feedback';
import { COVER_GRID } from '../../components/styles';
import type { LibraryManga } from '../library/library-utils';
import type { DiscoverMedia, DiscoverOrigin, DiscoverSort, DiscoverStatus } from './anilist-client';
import { DiscoverCard } from './discover-shelf';
import { findInLibrary } from './home-utils';
import { discoverBrowseQueryOptions } from './home-queries';

const SORT_OPTIONS: { value: DiscoverSort; label: string }[] = [
  { value: 'TRENDING', label: 'En tendencia' },
  { value: 'NEW', label: 'Nuevos estrenos' },
  { value: 'POPULAR', label: 'Populares' },
  { value: 'SCORE', label: 'Mejor valorados' },
];

/** The paginated catalog that the filters and the big links open. */
export function DiscoverCatalog({
  origin,
  genres,
  tags,
  status,
  sort,
  libraryIndex,
  hidden,
  onChangeSort,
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
      <div className="flex">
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
      </div>

      {catalog.isPending ? (
        <CoverGridSkeleton label="Cargando catálogo" />
      ) : catalog.isError && items.length === 0 ? (
        <ErrorBanner onRetry={() => void catalog.refetch()}>
          No se pudo cargar el catálogo: {catalog.error.message}
        </ErrorBanner>
      ) : items.length === 0 ? (
        <EmptyState title="Ningún manga coincide con estos filtros" />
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
