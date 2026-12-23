import { describe, expect, it } from 'vitest';
import { type HistoryChapter, dayLabel, entryLabel, groupHistory } from './history-utils';

const chapter = (id: number, mangaId: number, date: Date, patch: Partial<HistoryChapter> = {}): HistoryChapter => ({
  id,
  name: `Capítulo ${id}`,
  isRead: true,
  lastPageRead: 0,
  pageCount: 20,
  lastReadAt: String(date.getTime() / 1000),
  manga: { id: mangaId, title: `Manga ${mangaId}`, thumbnailUrl: null, meta: [] },
  ...patch,
});

const at = (day: number, hour: number) => new Date(2026, 11, day, hour);

describe('groupHistory', () => {
  it('joins chapters of the same manga read in a row, but not across days or other mangas', () => {
    const days = groupHistory([
      chapter(5, 1, at(22, 10)),
      chapter(4, 1, at(22, 9)),
      chapter(9, 2, at(22, 8)),
      chapter(3, 1, at(22, 1)),
      chapter(2, 1, at(21, 23)),
    ]);
    expect(days.map(({ day, entries }) => [day, entries.map((entry) => [entry.chapter.id, entry.more])])).toEqual([
      ['2026-12-22', [[5, 1], [9, 0], [3, 0]]],
      ['2026-12-21', [[2, 0]]],
    ]);
  });

  it('ignores a chapter repeated between pages', () => {
    const repeated = chapter(5, 1, at(22, 10));
    expect(groupHistory([repeated, repeated])[0]?.entries).toEqual([{ chapter: repeated, more: 0 }]);
  });
});

describe('labels', () => {
  it('names the day', () => {
    const now = at(22, 12);
    expect(dayLabel('2026-12-22', now)).toBe('Hoy');
    expect(dayLabel('2026-12-21', now)).toBe('Ayer');
    expect(dayLabel('2026-12-18', now)).toBe('Viernes, 18 de diciembre');
    expect(dayLabel('2025-03-02', now)).toBe('2 de marzo de 2025');
  });

  it('shows the page only when one chapter was left half read', () => {
    const half = chapter(7, 1, at(22, 10), { isRead: false, lastPageRead: 4 });
    expect(entryLabel({ chapter: half, more: 0 })).toBe('Capítulo 7 · Página 5 de 20');
    expect(entryLabel({ chapter: half, more: 2 })).toBe('Capítulo 7 y 2 más');
    expect(entryLabel({ chapter: { ...half, isRead: true }, more: 0 })).toBe('Capítulo 7');
  });
});
