import { describe, expect, it } from 'vitest';
import type { LibraryManga } from '../library/library-utils';
import { continueReadingMangas } from './home-utils';

const manga = (id: number, opened: number, finished: number | null, unread = true) =>
  ({
    id,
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
