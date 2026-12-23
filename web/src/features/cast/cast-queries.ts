import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { fetchCast } from '../home/anilist-client';

export function castQueryOptions(mediaId: number, enabled: boolean) {
  return queryOptions({
    queryKey: queryKeys.cast(mediaId),
    queryFn: ({ signal }) => fetchCast(mediaId, signal),
    staleTime: 60 * 60_000,
    gcTime: 60 * 60_000,
    retry: 0,
    enabled,
  });
}
