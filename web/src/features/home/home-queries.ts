import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { type DiscoverOrigin, fetchDiscoverHome } from './anilist-client';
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
