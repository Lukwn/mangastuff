import { describe, expect, it } from 'vitest';
import type { LibraryManga } from '../library/library-utils';
import { continueReadingMangas, recentLibraryUpdates } from './home-utils';

const manga = (id: number, opened: number, finished: number | null, unread = true) =>
  ({
    id,
    meta: [],
    unreadCount: unread ? 1 : 0,
    lastReadChapter: { lastReadAt: String(opened) },
    latestReadChapter: finished === null ? null : { lastReadAt: String(finished) },
    firstUnreadChapter: unread ? { id: 1 } : null,
  }) as unknown as LibraryManga;

describe('continueReadingMangas', () => {
  it('goes by the last chapter opened, even if none has been finished', () => {
    const halfway = manga(1, 300, null);
    const older = manga(2, 200, 100);
    const never = manga(3, 0, null);
    const finished = manga(4, 400, 400, false);
    expect(continueReadingMangas([never, older, finished, halfway])).toEqual([halfway, older]);
  });
});

describe('gathering chapters', () => {
  const batched = (id: number, unreadCount: number) =>
    ({
      id,
      unreadCount,
      meta: [{ key: 'lector.batch', value: '5' }],
      lastReadChapter: { lastReadAt: '100' },
      firstUnreadChapter: { id: 1, fetchedAt: '200' },
      latestUploadedChapter: { uploadDate: '1000' },
    }) as unknown as LibraryManga;

  it('keeps a series away from news and the front page until it has them all', () => {
    const waiting = batched(1, 3);
    const ready = batched(2, 5);
    expect(recentLibraryUpdates([waiting, ready])).toEqual([ready]);
    expect(continueReadingMangas([waiting, ready])).toEqual([ready]);
  });
});
