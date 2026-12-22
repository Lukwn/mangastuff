import { describe, expect, it } from 'vitest';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import {
  CHAPTERS_STALE_AFTER_S,
  fetchNeed,
  formatUploadDate,
  readTarget,
  readingProgress,
  unreadBefore,
  visibleChapters,
} from './chapter-utils';

function chapter(id: number, isRead = false): ChapterListItemFragment {
  return { id, name: `Cap. ${id}`, sourceOrder: id, isRead, lastPageRead: 0 } as ChapterListItemFragment;
}

describe('fetchNeed', () => {
  const now = 1_800_000_000;
  const manga = (secondsAgo: number, initialized = true) => ({
    initialized,
    chaptersLastFetchedAt: String(now - secondsAgo),
  });

  it('scrapes when there is nothing cached', () => {
    expect(fetchNeed(manga(10, false), 5, now)).toBe('required');
    expect(fetchNeed(manga(10), 0, now)).toBe('required');
    expect(fetchNeed({ initialized: true, chaptersLastFetchedAt: '0' }, 5, now)).toBe('required');
  });

  it('treats the timestamp as seconds', () => {
    expect(fetchNeed(manga(CHAPTERS_STALE_AFTER_S - 1), 5, now)).toBe('fresh');
    expect(fetchNeed(manga(CHAPTERS_STALE_AFTER_S + 1), 5, now)).toBe('stale');
  });
});

describe('chapter lists', () => {
  const chapters = [chapter(3), chapter(1, true), chapter(2)];

  it('sorts and hides read chapters without touching the original', () => {
    expect(visibleChapters(chapters, true, false).map(({ id }) => id)).toEqual([3, 2, 1]);
    expect(visibleChapters(chapters, false, true).map(({ id }) => id)).toEqual([2, 3]);
    expect(chapters.map(({ id }) => id)).toEqual([3, 1, 2]);
  });

  it('finds the unread chapters before one', () => {
    expect(unreadBefore(chapters, chapter(3))).toEqual([2]);
  });
});

describe('readTarget', () => {
  const chapters = [chapter(2), chapter(1)];
  const unread = (id: number, lastPageRead = 0) => ({ id, name: `Cap. ${id}`, lastPageRead });

  it('starts, continues or re-reads', () => {
    type Manga = Parameters<typeof readTarget>[0];
    const label = (manga: unknown) => readTarget(manga as Manga, chapters)?.label;
    expect(label({ firstUnreadChapter: unread(1), lastReadChapter: null })).toBe('Empezar a leer');
    expect(label({ firstUnreadChapter: unread(1, 4), lastReadChapter: null })).toBe('Seguir por Cap. 1');
    expect(label({ firstUnreadChapter: unread(2), lastReadChapter: { id: 1 } })).toBe('Seguir por Cap. 2');
    expect(label({ firstUnreadChapter: null, lastReadChapter: { id: 2 } })).toBe('Releer desde el principio');
    expect(readTarget({ firstUnreadChapter: null, lastReadChapter: null } as Manga, [])).toBeNull();
  });
});

describe('readingProgress', () => {
  it('says how many there are and the furthest one read', () => {
    const numbered = (id: number, isRead: boolean) => ({ ...chapter(id, isRead), chapterNumber: id });
    expect(readingProgress([])).toBeNull();
    expect(readingProgress([numbered(1, false), numbered(2, false)])).toBe('2');
    expect(readingProgress([numbered(3, false), numbered(2, true), numbered(1, true)])).toBe('3, leídos hasta el 2');
    expect(readingProgress([numbered(1, true)])).toBe('1, todos leídos');
  });
});

describe('formatUploadDate', () => {
  it('treats the value as milliseconds and 0 as unknown', () => {
    expect(formatUploadDate('1700000000000')).toContain('2023');
    expect(formatUploadDate('0')).toBeNull();
  });
});
