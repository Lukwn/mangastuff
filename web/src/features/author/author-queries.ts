import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { fetchMangaStaff, fetchStaff } from '../home/anilist-client';

// AniList limits requests, and what someone has made changes slowly.
const HOUR_MS = 60 * 60_000;

export function mangaStaffQueryOptions(mediaId: number, enabled: boolean) {
  return queryOptions({
    queryKey: queryKeys.mangaStaff(mediaId),
    queryFn: ({ signal }) => fetchMangaStaff(mediaId, signal),
    staleTime: HOUR_MS,
    gcTime: HOUR_MS,
    enabled,
  });
}

export function staffQueryOptions(staffId: number, enabled: boolean) {
  return queryOptions({
    queryKey: queryKeys.staff(staffId),
    queryFn: ({ signal }) => fetchStaff(staffId, signal),
    staleTime: HOUR_MS,
    gcTime: HOUR_MS,
    enabled,
  });
}
