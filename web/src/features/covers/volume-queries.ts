import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { mediaArtQueryOptions } from '../home/manga-art';
import { aniListIdQueryOptions } from '../home/recommendation-queries';
import { type Volume, fetchVolumes } from './covers-api';

const DAY_MS = 24 * 60 * 60_000;
/** The service takes titles up to this long. */
const MAX_TITLE = 300;
/** Which locale goes first when two have as many volumes. */
const PREFERRED = ['es', 'es-la', 'en', 'ja'];
const NO_VOLUMES: Volume[] = [];

/** Covers of the volumes of a manga, from MangaDex by way of its AniList id. */
export function useVolumes(
  manga: { id: number; title: string; meta: readonly { key: string; value: string }[] },
  enabled: boolean,
): { volumes: Volume[]; loading: boolean; failed: boolean; retry: () => void } {
  const queryClient = useQueryClient();
  const id = useQuery(aniListIdQueryOptions(queryClient, manga, enabled));
  const anilistId = id.data ?? 0;
  const art = useQuery(mediaArtQueryOptions(anilistId, enabled && anilistId > 0));
  // Without the titles of AniList, the one of the source will do.
  const titles = [
    ...new Set(
      [art.data?.title.english, art.data?.title.romaji, manga.title]
        .map((title) => title?.trim().slice(0, MAX_TITLE))
        .filter((title): title is string => Boolean(title)),
    ),
  ];
  const titled = art.isSuccess || art.isError;
  const volumes = useQuery({
    queryKey: queryKeys.volumes(anilistId, titles),
    queryFn: ({ signal }) => fetchVolumes(anilistId, titles, signal),
    staleTime: DAY_MS,
    gcTime: DAY_MS,
    retry: 0,
    enabled: enabled && anilistId > 0 && titled,
  });

  return {
    volumes: volumes.data ?? NO_VOLUMES,
    loading: enabled && (id.isPending || (anilistId > 0 && (!titled || volumes.isPending))),
    failed: id.isError || volumes.isError,
    retry: () => void (id.isError ? id.refetch() : volumes.refetch()),
  };
}

const rank = (locale: string) => {
  const at = PREFERRED.indexOf(locale);
  return at === -1 ? PREFERRED.length : at;
};

// Android has localesOf and localeLabel in ui/covers/VolumeLocales.kt: change both together.
/** Locales with some cover, the one with most volumes first. */
export function localesOf(volumes: readonly Volume[]): string[] {
  const counts = new Map<string, number>();
  for (const volume of volumes) {
    for (const locale of new Set(volume.covers.map((cover) => cover.locale))) {
      counts.set(locale, (counts.get(locale) ?? 0) + 1);
    }
  }
  return [...counts]
    .sort(([a, countA], [b, countB]) => countB - countA || rank(a) - rank(b) || a.localeCompare(b))
    .map(([locale]) => locale);
}

/** Its cover in that locale, otherwise that of the first edition. */
export function coverIn(volume: Volume, locale: string | undefined): string | undefined {
  return (volume.covers.find((cover) => cover.locale === locale) ?? volume.covers[0])?.imageUrl;
}

const languageNames = new Intl.DisplayNames(['es'], { type: 'language' });

export function localeLabel(locale: string): string {
  let name = locale;
  if (locale === 'es-la') name = 'español (Latinoamérica)';
  else {
    try {
      name = languageNames.of(locale) ?? locale;
    } catch {
      // Not a language tag: shown as it comes.
    }
  }
  return name.charAt(0).toUpperCase() + name.slice(1);
}
