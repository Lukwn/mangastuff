/** Page indices shown together, in reading order (1 or 2 pages). */
export type Spread = readonly number[];

export interface SpreadOptions {
  /** Two pages per spread; false = one page at a time. */
  double: boolean;
  /** First page (cover) alone so the rest of the spreads line up as printed. */
  coverOffset: boolean;
}

/**
 * Groups pages into spreads. A wide page (already a double spread in the scan) is always
 * shown alone and never paired, so it does not shift the pairing of the rest of the
 * chapter. `isWide` returns false while a page's size is unknown: spreads are rebuilt
 * as sizes arrive, and the reader only shows a spread once all its pages are decoded.
 */
export function buildSpreads(
  pageCount: number,
  isWide: (index: number) => boolean,
  { double, coverOffset }: SpreadOptions,
): Spread[] {
  const spreads: Spread[] = [];
  let index = 0;
  while (index < pageCount) {
    const alone =
      !double ||
      (index === 0 && coverOffset) ||
      index === pageCount - 1 ||
      isWide(index) ||
      isWide(index + 1);
    if (alone) {
      spreads.push([index]);
      index += 1;
    } else {
      spreads.push([index, index + 1]);
      index += 2;
    }
  }
  return spreads;
}

/** Index of the spread containing `page` (pages are sorted, so binary search). */
export function spreadIndexOf(spreads: readonly Spread[], page: number): number {
  let low = 0;
  let high = spreads.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const spread = spreads[middle] as Spread;
    const first = spread[0] as number;
    const last = spread[spread.length - 1] as number;
    if (page < first) high = middle - 1;
    else if (page > last) low = middle + 1;
    else return middle;
  }
  return Math.max(0, Math.min(low, spreads.length - 1));
}
