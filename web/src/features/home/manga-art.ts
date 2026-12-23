import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { type MediaArt, fetchMediaArt } from './anilist-client';
import { storedAniListId } from './home-utils';
import { aniListIdQueryOptions } from './recommendation-queries';

const DAY_MS = 24 * 60 * 60_000;

export function mediaArtQueryOptions(mediaId: number, enabled: boolean) {
  return queryOptions({
    queryKey: queryKeys.mediaArt(mediaId),
    queryFn: ({ signal }) => fetchMediaArt(mediaId, signal),
    staleTime: DAY_MS,
    gcTime: DAY_MS,
    retry: 0,
    enabled,
  });
}

type ArtSubject = { id: number; title: string; meta: readonly { key: string; value: string }[] };

/**
 * Banner of a manga on AniList, if its id is already known: a decoration does not justify
 * searching for it by title. Undefined while loading, without one, or if AniList fails.
 */
export function useMangaArt(manga: ArtSubject): MediaArt | undefined {
  return useMangaArtState(manga).art;
}

/** Like `useMangaArt`, also telling whether anything else is still coming. */
export function useMangaArtState(manga: ArtSubject): { art: MediaArt | undefined; settled: boolean } {
  const queryClient = useQueryClient();
  const known = storedAniListId(manga.meta) !== undefined;
  // Shared with «Similares», which may find the id while the page is open.
  const id = useQuery(aniListIdQueryOptions(queryClient, manga, known));
  const art = useQuery(mediaArtQueryOptions(id.data ?? 0, Boolean(id.data)));
  // Not `isPending`, which a disabled query never leaves.
  return { art: art.data, settled: id.data ? art.isFetched : !known || id.isFetched };
}
