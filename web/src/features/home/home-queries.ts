import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import {
  type DiscoverOrigin,
  type DiscoverSort,
  type DiscoverStatus,
  fetchDiscoverBrowse,
  fetchDiscoverHome,
  fetchMediaRecommendations,
} from './anilist-client';
import { recentStartDateInt } from './home-utils';

interface DiscoverHomeQueryParams {
  origin: DiscoverOrigin;
  genres: readonly string[];
  enabled: boolean;
}

export function discoverHomeQueryOptions({ origin, genres, enabled }: DiscoverHomeQueryParams) {
  const genresKey = genres.join(',');
  return queryOptions({
    queryKey: queryKeys.discoverHome(origin, genresKey),
    queryFn: ({ signal }) =>
      fetchDiscoverHome({
        origin,
        genres,
        minStartDate: recentStartDateInt(),
        signal,
      }),
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    retry: 1,
    enabled,
  });
}

interface DiscoverBrowseQueryParams {
  origin: DiscoverOrigin;
  genres: readonly string[];
  tags: readonly string[];
  status: DiscoverStatus;
  sort: DiscoverSort;
  enabled: boolean;
}

export function discoverBrowseQueryOptions({
  origin,
  genres,
  tags,
  status,
  sort,
  enabled,
}: DiscoverBrowseQueryParams) {
  const genresKey = [...genres].sort().join(',');
  const tagsKey = [...tags].sort().join(',');
  return infiniteQueryOptions({
    queryKey: queryKeys.discoverBrowse(origin, genresKey, tagsKey, status, sort),
    queryFn: ({ pageParam, signal }) =>
      fetchDiscoverBrowse({
        page: pageParam,
        origin,
        genres,
        tags,
        status,
        sort,
        minStartDate: recentStartDateInt(),
        signal,
      }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.hasNextPage ? pages.length + 1 : undefined),
    staleTime: 15 * 60_000,
    gcTime: 30 * 60_000,
    retry: 1,
    enabled,
  });
}

export function mediaRecommendationsQueryOptions(mediaId: number, enabled: boolean) {
  return queryOptions({
    queryKey: queryKeys.mediaRecommendations(mediaId),
    queryFn: ({ signal }) => fetchMediaRecommendations(mediaId, signal),
    staleTime: 60 * 60_000,
    gcTime: 2 * 60 * 60_000,
    retry: 0,
    enabled,
  });
}
