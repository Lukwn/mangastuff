import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { type MediaArt, fetchMediaArt } from './anilist-client';
import { storedAniListId } from './home-utils';
import { aniListIdQueryOptions } from './recommendation-queries';

const DAY_MS = 24 * 60 * 60_000;

function mediaArtQueryOptions(mediaId: number, enabled: boolean) {
  return queryOptions({
    queryKey: queryKeys.mediaArt(mediaId),
    queryFn: ({ signal }) => fetchMediaArt(mediaId, signal),
    staleTime: DAY_MS,
    gcTime: DAY_MS,
    retry: 0,
    enabled,
  });
}

/**
 * Banner of a manga on AniList, if its id is already known: a decoration does not justify
 * searching for it by title. Undefined while loading, without one, or if AniList fails.
 */
export function useMangaArt(manga: {
  id: number;
  title: string;
  meta: readonly { key: string; value: string }[];
}): MediaArt | undefined {
  const queryClient = useQueryClient();
  const known = storedAniListId(manga.meta) !== undefined;
  // Shared with «Similares», which may find the id while the page is open.
  const { data: mediaId } = useQuery(aniListIdQueryOptions(queryClient, manga, known));
  return useQuery(mediaArtQueryOptions(mediaId ?? 0, Boolean(mediaId))).data;
}
