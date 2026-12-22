import type { SourceItemFragment } from '../../graphql/generated/graphql';
import { normalizeForSearch } from '../library/library-utils';
import type { SourceManga } from './browse-queries';

/** Rank of a title that has nothing to do with the query. */
export const NO_MATCH = 4;

/** Up to this rank the query words are whole words of the title. */
const WHOLE_WORDS_RANK = 2;

export const MAX_MATCHES = 12;

/** The same for every spelling of a title: "Real PG", "RealPG" and "REAL: PG!". */
export function titleKey(title: string): string {
  const normalized = normalizeForSearch(title);
  // A title made only of symbols keeps them, or all of those would share the empty key.
  return normalized.replace(/[^\p{L}\p{N}]/gu, '') || normalized;
}

function words(text: string): string[] {
  return normalizeForSearch(text)
    .replace(/['’]/g, '') // "Don't" is one word, however it is typed.
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** How similar a title is to the query: 0 is the same title, `NO_MATCH` the least similar. */
export function titleRank(title: string, query: string): number {
  const wanted = words(query);
  if (wanted.length === 0) return NO_MATCH;
  if (titleKey(title) === titleKey(query)) return 0;
  const found = words(title);
  const phraseAt = (start: number) => wanted.every((word, index) => found[start + index] === word);
  if (phraseAt(0)) return 1;
  if (found.some((_, start) => phraseAt(start))) return WHOLE_WORDS_RANK;
  if (wanted.every((word) => found.some((other) => other.startsWith(word)))) return 3;
  return NO_MATCH;
}

/** Most similar titles first; the rest keep the order of the source. */
export function sortByRelevance<T extends { title: string }>(mangas: readonly T[], query: string): T[] {
  return mangas
    .map((manga) => ({ manga, rank: titleRank(manga.title, query) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ manga }) => manga);
}

export interface MatchEntry {
  manga: SourceManga;
  source: SourceItemFragment;
}

/** One title, and where it has been found. */
export interface MangaMatch {
  key: string;
  title: string;
  entries: MatchEntry[];
  sourceCount: number;
}

/** The titles that resemble the query, joining the one found in several sources. */
export function bestMatches(
  results: readonly { source: SourceItemFragment; mangas: readonly SourceManga[] }[],
  query: string,
): MangaMatch[] {
  // A Map keeps the order of appearance, which breaks the ties of the sort.
  const groups = new Map<string, { rank: number; entries: MatchEntry[] }>();
  for (const { source, mangas } of results) {
    for (const manga of mangas) {
      const rank = titleRank(manga.title, query);
      if (rank >= NO_MATCH) continue;
      const key = titleKey(manga.title);
      const group = groups.get(key) ?? { rank, entries: [] };
      if (group.entries.some((entry) => entry.manga.id === manga.id)) continue;
      group.rank = Math.min(group.rank, rank);
      group.entries.push({ manga, source });
      groups.set(key, group);
    }
  }

  // Words that are only begun count when there is nothing better.
  const hasWholeWords = [...groups.values()].some((group) => group.rank <= WHOLE_WORDS_RANK);

  return [...groups]
    .filter(([, group]) => !hasWholeWords || group.rank <= WHOLE_WORDS_RANK)
    .map(([key, { rank, entries }]) => {
      const sorted = [...entries].sort((a, b) => Number(b.manga.inLibrary) - Number(a.manga.inLibrary));
      return {
        rank,
        match: {
          key,
          title: sorted[0]!.manga.title,
          entries: sorted,
          sourceCount: new Set(sorted.map((entry) => entry.source.id)).size,
        },
      };
    })
    .sort((a, b) => a.rank - b.rank || b.match.sourceCount - a.match.sourceCount)
    .slice(0, MAX_MATCHES)
    .map(({ match }) => match);
}
