import { type SpreadOptions, buildSpreads, spreadIndexOf } from './paged/spreads';

const VERTICAL_GENRE = /webtoon|manhwa|manhua|long ?strip|web comic|tira vertical/i;

/** Read by scrolling down, going by what its source says. */
export function isVertical(genres: readonly string[]): boolean {
  return genres.some((genre) => VERTICAL_GENRE.test(genre));
}

/**
 * What is seen on opening the cover, as page indexes: under it, the page further on in the
 * spread; on its back, the first one, when there are two.
 */
export function openingPages(
  pageCount: number,
  startPage: number,
  options: SpreadOptions,
): { under: number | null; back: number | null } {
  if (pageCount === 0) return { under: null, back: null };
  const spreads = buildSpreads(pageCount, () => false, options);
  const [first = 0, second] = spreads[spreadIndexOf(spreads, Math.min(startPage, pageCount - 1))] ?? [];
  return second === undefined ? { under: first, back: null } : { under: second, back: first };
}
