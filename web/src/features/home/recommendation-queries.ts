import { type QueryClient, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import {
  DeleteGlobalMetaDocument,
  GlobalMetasDocument,
  SetGlobalMetaDocument,
  SetMangaMetasDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';
import type { LibraryManga } from '../library/library-utils';
import {
  type DiscoverMedia,
  type DiscoverOrigin,
  fetchMediaByIds,
  fetchRecommendationGraph,
  matchTitles,
} from './anilist-client';
import { findInLibrary, preferredTitle, storedAniListId, toLibraryEntry } from './home-utils';
import {
  ANILIST_ID_META,
  HIDDEN_MEDIA_PREFIX,
  type PersonalShelves,
  type RankedRecommendation,
  type Seed,
  buildShelves,
  cleanTitle,
  encodeAniListId,
  pickSeeds,
  rankRecommendations,
} from './recommender';

const DAY_MS = 24 * 60 * 60_000;
/** AniList returns at most this many entries per request. */
const MAX_CANDIDATES = 50;

interface PersonalRecommendations {
  seeds: Seed[];
  ranked: RankedRecommendation[];
  media: DiscoverMedia[];
}

// Kept across visits: what others recommend changes slowly, and AniList limits requests.
const CACHE_KEY = 'lector.recommendations';

interface CachedRecommendations {
  seedsKey: string;
  savedAt: number;
  data: PersonalRecommendations;
}

function readCache(seedsKey: string): CachedRecommendations | null {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as CachedRecommendations | null;
    return cached?.seedsKey === seedsKey && Date.now() - cached.savedAt < DAY_MS ? cached : null;
  } catch {
    return null;
  }
}

function writeCache(entry: CachedRecommendations) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Storage full or disabled: they are fetched again on the next visit.
  }
}

/** Saves the matches in Suwayomi, for every device. Failing only means matching again. */
async function saveAniListIds(queryClient: QueryClient, matches: readonly { mangaId: number; mediaId: number | null }[]) {
  if (matches.length === 0) return;
  const now = Date.now() / 1000;
  const items = matches.map(({ mangaId, mediaId }) => ({
    mangaIds: [mangaId],
    metas: [{ key: ANILIST_ID_META, value: encodeAniListId(mediaId, now) }],
  }));
  try {
    await execute(SetMangaMetasDocument, { items });
  } catch (error) {
    console.warn('Failed to save AniList ids', error);
    return;
  }
  const saved = new Map(items.map((item) => [item.mangaIds[0], item.metas]));
  queryClient.setQueryData<LibraryManga[]>(queryKeys.libraryMangas, (mangas) =>
    mangas?.map((manga) => {
      const metas = saved.get(manga.id);
      return metas
        ? { ...manga, meta: [...manga.meta.filter((item) => item.key !== ANILIST_ID_META), ...metas] }
        : manga;
    }),
  );
}

async function fetchPersonalRecommendations(
  queryClient: QueryClient,
  mangas: readonly LibraryManga[],
  hidden: ReadonlySet<number>,
  signal: AbortSignal,
): Promise<PersonalRecommendations> {
  const byId = new Map(mangas.map((manga) => [manga.id, manga]));
  const picked = pickSeeds(mangas.map(toLibraryEntry), Date.now() / 1000);
  const mediaIds = new Map<number, number | null>();
  for (const seed of picked) {
    const stored = storedAniListId(byId.get(seed.id)?.meta ?? []);
    if (stored !== undefined) mediaIds.set(seed.id, stored);
  }

  const missing = picked.filter((seed) => !mediaIds.has(seed.id));
  const matched = await matchTitles(missing.map((seed) => seed.title), signal);
  const matches = missing.map((seed, index) => ({ mangaId: seed.id, mediaId: matched[index] ?? null }));
  for (const { mangaId, mediaId } of matches) mediaIds.set(mangaId, mediaId);
  void saveAniListIds(queryClient, matches);

  const seeds: Seed[] = [];
  for (const { id, title, weight } of picked) {
    const mediaId = mediaIds.get(id);
    // The same manga from two sources counts once.
    if (mediaId && !seeds.some((seed) => seed.mediaId === mediaId)) {
      seeds.push({ mediaId, title: cleanTitle(title), weight });
    }
  }
  if (seeds.length === 0) return { seeds, ranked: [], media: [] };

  const graph = await fetchRecommendationGraph(seeds.map((seed) => seed.mediaId), signal);
  const owned = new Set(mangas.map((manga) => storedAniListId(manga.meta)));
  const ranked = rankRecommendations(seeds, graph)
    .filter((item) => !owned.has(item.id) && !hidden.has(item.id))
    .slice(0, MAX_CANDIDATES);
  return { seeds, ranked, media: await fetchMediaByIds(ranked.map((item) => item.id), signal) };
}

const NO_SHELVES: PersonalShelves = { forYou: [], because: [] };

/** «Para ti» and «Porque lees…», from what the user reads. Empty until loaded or if AniList fails. */
export function usePersonalShelves({
  mangas,
  libraryIndex,
  hidden,
  origin,
  enabled,
}: {
  mangas: readonly LibraryManga[];
  libraryIndex: ReadonlyMap<string, LibraryManga>;
  /** Undefined while loading: recommendations wait for it. */
  hidden: ReadonlyMap<number, string> | undefined;
  origin: DiscoverOrigin;
  enabled: boolean;
}): { shelves: PersonalShelves; isPending: boolean } {
  const queryClient = useQueryClient();
  const [now] = useState(() => Date.now() / 1000);
  // The set of seeds, not their order: reading a chapter must not trigger new requests.
  const seedsKey = useMemo(
    () =>
      pickSeeds(mangas.map(toLibraryEntry), now)
        .map((seed) => seed.id)
        .sort((a, b) => a - b)
        .join(','),
    [mangas, now],
  );
  const query = useQuery({
    queryKey: queryKeys.personalRecommendations(seedsKey),
    queryFn: async ({ signal }) => {
      const data = await fetchPersonalRecommendations(queryClient, mangas, new Set(hidden?.keys()), signal);
      writeCache({ seedsKey, savedAt: Date.now(), data });
      return data;
    },
    initialData: () => readCache(seedsKey)?.data,
    initialDataUpdatedAt: () => readCache(seedsKey)?.savedAt,
    placeholderData: (previous) => previous,
    staleTime: DAY_MS,
    gcTime: DAY_MS,
    retry: 1,
    enabled: enabled && seedsKey !== '' && hidden !== undefined,
  });

  const { data } = query;
  const shelves = useMemo(() => {
    if (!data) return NO_SHELVES;
    return buildShelves(
      data.ranked,
      data.seeds,
      new Map(data.media.map((media) => [media.id, media])),
      (media) =>
        media.format !== 'NOVEL' &&
        (origin === 'ALL' || media.countryOfOrigin === origin) &&
        !hidden?.has(media.id) &&
        !findInLibrary(media, libraryIndex),
    );
  }, [data, hidden, origin, libraryIndex]);
  return { shelves, isPending: query.isLoading };
}

/** AniList id of a manga: the stored one, or searched by title (and stored) the first time. */
export function aniListIdQueryOptions(
  queryClient: QueryClient,
  manga: { id: number; title: string; meta: readonly { key: string; value: string }[] },
  enabled: boolean,
) {
  return queryOptions({
    queryKey: queryKeys.aniListId(manga.id),
    queryFn: async ({ signal }) => {
      const stored = storedAniListId(manga.meta);
      if (stored !== undefined) return stored;
      const [mediaId = null] = await matchTitles([manga.title], signal);
      void saveAniListIds(queryClient, [{ mangaId: manga.id, mediaId }]);
      return mediaId;
    },
    staleTime: DAY_MS,
    gcTime: DAY_MS,
    retry: 0,
    enabled,
  });
}

function hiddenTitle(value: string): string {
  try {
    const parsed = JSON.parse(value) as { t?: unknown };
    return typeof parsed.t === 'string' ? parsed.t : 'Sin título';
  } catch {
    return 'Sin título';
  }
}

/** «No me interesa»: AniList id → title. Stored in Suwayomi, one key per manga. */
export function useHiddenMedia() {
  return useQuery({
    queryKey: queryKeys.hiddenMedia,
    queryFn: async ({ signal }) => {
      const { metas } = await execute(GlobalMetasDocument, { prefix: HIDDEN_MEDIA_PREFIX }, { signal });
      return new Map(
        metas.nodes
          .map((meta) => [Number(meta.key.slice(HIDDEN_MEDIA_PREFIX.length)), hiddenTitle(meta.value)] as const)
          .filter(([id]) => Number.isInteger(id) && id > 0),
      );
    },
    staleTime: 5 * 60_000,
    // A Map is not JSON: structural sharing would compare it as an empty object.
    structuralSharing: false,
  });
}

export function useSetHidden() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, title, hide }: { id: number; title: string; hide: boolean }) => {
      const key = `${HIDDEN_MEDIA_PREFIX}${id}`;
      if (hide) await execute(SetGlobalMetaDocument, { key, value: JSON.stringify({ t: title }) });
      else await execute(DeleteGlobalMetaDocument, { key });
    },
    onMutate: async ({ id, title, hide }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.hiddenMedia });
      queryClient.setQueryData<ReadonlyMap<number, string>>(queryKeys.hiddenMedia, (current) => {
        const next = new Map(current);
        if (hide) next.set(id, title);
        else next.delete(id);
        return next;
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.hiddenMedia }),
  });
}

export function hideVariables(media: DiscoverMedia, hide: boolean) {
  return { id: media.id, title: preferredTitle(media), hide };
}
