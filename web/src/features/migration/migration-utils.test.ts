import { describe, expect, it } from 'vitest';
import { formatChapterNumbers, planMigration } from './migration-utils';

type Chapter = Parameters<typeof planMigration>[0][number];

const chapter = (id: number, chapterNumber: number, patch: Partial<Chapter> = {}): Chapter => ({
  id,
  chapterNumber,
  isRead: false,
  isBookmarked: false,
  lastPageRead: 0,
  lastReadAt: '0',
  pageCount: 0,
  ...patch,
});

describe('planMigration', () => {
  it('copies what was read, bookmarked and left half read, by chapter number', () => {
    const plan = planMigration(
      [
        chapter(1, 1, { isRead: true, lastReadAt: '100', lastPageRead: 9 }),
        chapter(2, 2, { isRead: true, isBookmarked: true, lastReadAt: '200', lastPageRead: 9 }),
        chapter(3, 3, { lastPageRead: 5, lastReadAt: '150' }),
        chapter(4, 4),
      ],
      [chapter(11, 1), chapter(12, 2), chapter(13, 3), chapter(14, 4)],
    );
    expect(plan).toEqual({
      read: [11, 12],
      bookmarked: [12],
      partial: [{ id: 13, lastPageRead: 5 }],
      latest: { id: 12, lastPageRead: 9, isRead: true },
      missing: [],
    });
  });

  it('counts as read the extra chapters of the new source, but not the ones left unread', () => {
    const plan = planMigration(
      [chapter(1, 1, { isRead: true }), chapter(2, 2), chapter(3, 3, { isRead: true })],
      [chapter(11, 1), chapter(12, 1.5), chapter(13, 2), chapter(14, 3), chapter(15, 3.5), chapter(16, 4)],
    );
    expect(plan.read).toEqual([11, 12, 14]);
  });

  it('says which chapters read before are missing', () => {
    const plan = planMigration(
      [chapter(1, 1, { isRead: true }), chapter(2, 2, { isRead: true, lastReadAt: '9' })],
      [chapter(11, 1)],
    );
    expect(plan.missing).toEqual([2]);
    expect(plan.latest).toBeNull();
  });

  it('never undoes the progress of the new manga, nor matches chapters without a number', () => {
    const plan = planMigration(
      [chapter(1, 1, { lastPageRead: 2, lastReadAt: '5' }), chapter(2, -1, { isRead: true })],
      [chapter(11, 1, { isRead: true, lastPageRead: 8 }), chapter(12, -1)],
    );
    expect(plan).toEqual({
      read: [],
      bookmarked: [],
      partial: [],
      latest: { id: 11, lastPageRead: 8, isRead: true },
      missing: [],
    });
  });

  it('keeps the page inside the new chapter and marks every version of it', () => {
    const plan = planMigration(
      [chapter(1, 1, { isRead: true }), chapter(2, 2, { lastPageRead: 50, lastReadAt: '5' })],
      [chapter(11, 1), chapter(12, 1), chapter(13, 2, { pageCount: 20 })],
    );
    expect(plan.read).toEqual([11, 12]);
    expect(plan.latest).toEqual({ id: 13, lastPageRead: 19, isRead: false });
  });
});

it('formats runs of chapters', () => {
  expect(formatChapterNumbers([3, 7, 8, 9, 10.5, 20])).toBe('3, 7-9, 10.5, 20');
});
