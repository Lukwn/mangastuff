import { describe, expect, it } from 'vitest';
import { type Bookmark, bookmarkLabel, bookmarkStatus, groupBookmarks } from './bookmark-utils';

function bookmark(id: number, mangaId: number, patch: Partial<Bookmark> = {}): Bookmark {
  return {
    id,
    name: `Chapter ${id}`,
    chapterNumber: id,
    isRead: false,
    lastPageRead: 0,
    pageCount: -1,
    lastReadAt: '0',
    isBookmarked: true,
    manga: { id: mangaId, title: `Manga ${mangaId}`, thumbnailUrl: null, meta: [] },
    ...patch,
  };
}

const seconds = (date: string) => String(new Date(date).getTime() / 1000);
const now = new Date('2026-12-23T12:00:00');

describe('groupBookmarks', () => {
  it('puts the manga read last first and the highest number first', () => {
    const groups = groupBookmarks([
      bookmark(1, 1, { lastReadAt: '100' }),
      bookmark(2, 2, { lastReadAt: '300' }),
      bookmark(3, 1, { lastReadAt: '200' }),
    ]);
    expect(groups.map((group) => group.manga.id)).toEqual([2, 1]);
    expect(groups[1]!.chapters.map((chapter) => chapter.id)).toEqual([3, 1]);
  });
});

describe('bookmarkLabel', () => {
  it('only keeps what the name says besides the number', () => {
    expect(bookmarkLabel(bookmark(59, 1))).toEqual({ number: '59', title: '' });
    expect(bookmarkLabel(bookmark(59, 1, { name: 'Chapter 59: The duel' })).title).toBe('The duel');
  });

  it('shows the name when there is no number', () => {
    expect(bookmarkLabel(bookmark(1, 1, { name: 'Extra', chapterNumber: -1 }))).toEqual({ number: null, title: 'Extra' });
  });
});

describe('bookmarkStatus', () => {
  it('dates what was read, with the year only if it is another one', () => {
    const read = (date: string) => bookmarkStatus(bookmark(1, 1, { isRead: true, lastReadAt: seconds(date) }), now);
    expect(read('2026-12-19T12:00:00')).toBe('Leído el 19 de diciembre');
    expect(read('2025-03-02T12:00:00')).toBe('Leído el 2 de marzo de 2025');
  });

  it('says where it was left, or that it is unread', () => {
    expect(bookmarkStatus(bookmark(1, 1, { lastPageRead: 8, pageCount: 22 }), now)).toBe('Página 9 de 22');
    expect(bookmarkStatus(bookmark(1, 1), now)).toBe('Sin leer');
  });
});
