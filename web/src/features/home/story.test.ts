import { describe, expect, it } from 'vitest';
import type { LibraryManga } from '../library/library-utils';
import type { MediaRelation } from './anilist-client';
import { buildLibraryIndex } from './home-utils';
import { storyGroups } from './story';

const relation = (relationType: string, id: number, extra: Record<string, unknown> = {}) =>
  ({
    relationType,
    media: {
      id,
      type: 'MANGA',
      format: 'MANGA',
      isAdult: false,
      title: { english: `Title ${id}`, romaji: null, native: null },
      synonyms: [],
      ...extra,
    },
  }) as unknown as MediaRelation;

const owned = { id: 5, title: 'In the library', meta: [{ key: 'lector.anilistId', value: '2' }] } as LibraryManga;

describe('story', () => {
  it('groups prequels, sequels and the parent story', () => {
    const groups = storyGroups(
      [relation('PARENT', 1), relation('SEQUEL', 2), relation('SEQUEL', 3), relation('PREQUEL', 4), relation('SPIN_OFF', 6)],
      buildLibraryIndex([owned]),
    );
    expect(groups.map((group) => [group.label, group.entries.map((entry) => entry.title)])).toEqual([
      ['Precuela', ['Title 4']],
      ['Secuelas', ['In the library', 'Title 3']],
      ['Serie principal', ['Title 1']],
    ]);
  });

  it('keeps out what is not a manga and, unless owned, adult ones', () => {
    const groups = storyGroups(
      [
        relation('SEQUEL', 1, { type: 'ANIME' }),
        relation('SEQUEL', 3, { format: 'NOVEL' }),
        relation('SEQUEL', 4, { isAdult: true }),
        relation('SEQUEL', 2, { isAdult: true }),
      ],
      buildLibraryIndex([owned]),
    );
    expect(groups[0]!.entries.map((entry) => entry.media.id)).toEqual([2]);
  });

  it('shows at most three of each kind', () => {
    const groups = storyGroups([1, 2, 3, 4].map((id) => relation('SEQUEL', id)), new Map());
    expect(groups[0]!.entries).toHaveLength(3);
  });
});
