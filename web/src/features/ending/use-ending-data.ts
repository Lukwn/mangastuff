import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { MangaDetailFragment } from '../../graphql/generated/graphql';
import { clipsQueryOptions } from '../clips/clips-queries';
import { useVolumes } from '../covers/volume-queries';
import type { DiscoverMedia } from '../home/anilist-client';
import { mediaRecommendationsQueryOptions } from '../home/home-queries';
import { buildLibraryIndex, findInLibrary } from '../home/home-utils';
import { aniListIdQueryOptions, useHiddenMedia } from '../home/recommendation-queries';
import { libraryMangasQueryOptions } from '../library/library-queries';
import { type LibraryManga, lastReadAt } from '../library/library-utils';

/** The big suggestion is looked for in the library among this many. */
const BIG_CANDIDATES = 10;
const SMALL_PICKS = 4;

export interface Suggestion {
  media: DiscoverMedia;
  /** Set when it is already in the library (and not started). */
  manga: LibraryManga | undefined;
}

/** What to read next: what AniList readers recommend, without what is hidden or already begun. */
function useNextPicks(manga: MangaDetailFragment): { big: Suggestion | null; rest: Suggestion[] } {
  const queryClient = useQueryClient();
  const library = useQuery(libraryMangasQueryOptions());
  const hidden = useHiddenMedia();
  const mediaId = useQuery(aniListIdQueryOptions(queryClient, manga, true));
  const similar = useQuery(mediaRecommendationsQueryOptions(mediaId.data ?? 0, Boolean(mediaId.data)));
  // Both change which one goes big: without them it would swap under the reader's eyes.
  const settled = !library.isPending && !hidden.isPending;

  return useMemo(() => {
    if (!settled) return { big: null, rest: [] };
    const index = buildLibraryIndex(library.data ?? []);
    const picks = (similar.data ?? []).flatMap((media) => {
      const owned = findInLibrary(media, index);
      const started = owned && (lastReadAt(owned) > 0 || Boolean(owned.latestReadChapter));
      return hidden.data?.has(media.id) || started || owned?.id === manga.id ? [] : [{ media, manga: owned }];
    });
    const big = picks.slice(0, BIG_CANDIDATES).find((pick) => pick.manga) ?? picks[0] ?? null;
    return { big, rest: picks.filter((pick) => pick !== big).slice(0, SMALL_PICKS) };
  }, [settled, library.data, similar.data, hidden.data, manga.id]);
}

/** Everything the closing page asks for beyond the manga and its chapters. */
export function useEndingData(manga: MangaDetailFragment) {
  const volumes = useVolumes(manga, true);
  const clips = useQuery({
    ...clipsQueryOptions(),
    select: (all) => all.filter((clip) => clip.mangaId === manga.id),
  });
  const next = useNextPicks(manga);
  return { volumes, clips, next };
}
