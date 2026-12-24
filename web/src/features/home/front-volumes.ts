import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import type { FrontVolumes } from '../../lib/front-page';
import type { Volume } from '../covers/covers-api';
import { coverIn, localesOf } from '../covers/volume-queries';
import { groupByVolume } from '../manga/volume-groups';

/** Covers that fill the 1900×400 strip whole. */
const MOST = 7;
/** With fewer they would be cut too much. */
const FEWEST = 6;

/** The covers around the volume being read, or null when there are not enough to fill the strip. */
export function frontVolumes(
  volumes: readonly Volume[],
  chapters: readonly ChapterListItemFragment[],
  chapterId: number,
): FrontVolumes | null {
  const group = groupByVolume(volumes, chapters)?.find((item) =>
    item.chapters.some((chapter) => chapter.id === chapterId),
  );
  // A chapter not in any volume yet: the last one reached.
  const current = group?.volume ?? group?.after ?? group?.before;
  if (current === undefined || current === null) return null;

  const locale = localesOf(volumes)[0];
  const byNumber = new Map<number, FrontVolumes['covers'][number]>();
  for (const volume of volumes) {
    const number = Number(volume.volume);
    const url = coverIn(volume, locale);
    if (url && Number.isFinite(number) && !byNumber.has(number)) {
      byNumber.set(number, { volume: volume.volume, url: `${url}?size=512` });
    }
  }
  const sorted = [...byNumber].sort(([a], [b]) => a - b);
  const at = sorted.findIndex(([number]) => number === Number(current));
  if (at < 0 || sorted.length < FEWEST) return null;

  // Centred on the current one, without going past the ends.
  const size = Math.min(MOST, sorted.length);
  const start = Math.max(0, Math.min(at - Math.floor(size / 2), sorted.length - size));
  return { chapterId, current, covers: sorted.slice(start, start + size).map(([, cover]) => cover) };
}
