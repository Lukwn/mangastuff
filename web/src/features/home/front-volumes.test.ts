import { describe, expect, it } from 'vitest';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import type { Volume } from '../covers/covers-api';
import { frontVolumes } from './front-volumes';

/** Volumes of ten chapters each: volume 2 has the chapters 11 to 20. */
const volumesUpTo = (count: number): Volume[] =>
  Array.from({ length: count }, (_, at) => ({
    volume: String(at + 1),
    covers: [{ locale: 'ja', imageUrl: `/${at + 1}` }],
    chapters: [at * 10 + 1, at * 10 + 10],
  }));

/** Chapter ids are their numbers. */
const chapters = Array.from({ length: 115 }, (_, at) => ({
  id: at + 1,
  name: `Chapter ${at + 1}`,
  chapterNumber: at + 1,
  sourceOrder: at + 1,
  isRead: false,
})) as unknown as ChapterListItemFragment[];

const shown = (volumes: Volume[], chapterId: number) => {
  const found = frontVolumes(volumes, chapters, chapterId);
  return found && { current: found.current, covers: found.covers.map((cover) => Number(cover.volume)) };
};

describe('frontVolumes', () => {
  it('centres the strip on the volume being read', () => {
    expect(shown(volumesUpTo(11), 55)).toEqual({ current: '6', covers: [3, 4, 5, 6, 7, 8, 9] });
    expect(frontVolumes(volumesUpTo(11), chapters, 55)?.covers[0]).toEqual({ volume: '3', url: '/3?size=512' });
  });

  it('stops at both ends', () => {
    expect(shown(volumesUpTo(11), 1)?.covers).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(shown(volumesUpTo(11), 105)?.covers).toEqual([5, 6, 7, 8, 9, 10, 11]);
  });

  it('takes six volumes, but not five', () => {
    expect(shown(volumesUpTo(6), 25)?.covers).toEqual([1, 2, 3, 4, 5, 6]);
    expect(shown(volumesUpTo(5), 25)).toBeNull();
  });

  it('lights the last volume on a chapter after it', () => {
    expect(shown(volumesUpTo(11), 114)).toEqual({ current: '11', covers: [5, 6, 7, 8, 9, 10, 11] });
  });

  it('is nothing when the current volume has no cover', () => {
    const volumes = volumesUpTo(11);
    volumes[5]!.covers = [];
    expect(shown(volumes, 55)).toBeNull();
  });

  it('takes the covers of the main locale', () => {
    const volumes = volumesUpTo(7);
    volumes[0]!.covers.push({ locale: 'en', imageUrl: '/en-1' });
    expect(frontVolumes(volumes, chapters, 1)?.covers[0]?.url).toBe('/1?size=512');
  });

  it('is nothing for a chapter that is not in the list', () => {
    expect(shown(volumesUpTo(11), 999)).toBeNull();
  });
});
