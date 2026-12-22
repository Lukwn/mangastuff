import { describe, expect, it } from 'vitest';
import { type Reading, monthRange, readingMonth, shiftMonth } from './reading-month';

const december = { year: 2026, month: 11 }; // The 1st is a Tuesday.
let nextId = 1;
const read = (day: number, mangaId: number, times = 1): Reading[] =>
  Array.from({ length: times }, (_, index) => ({
    id: nextId++,
    lastReadAt: String(new Date(2026, 11, day, 20, index).getTime() / 1000),
    manga: { id: mangaId, title: `Manga ${mangaId}`, thumbnailUrl: null },
  }));
const outline = (month: ReturnType<typeof readingMonth>) =>
  month.cells.map((cell) =>
    cell.kind === 'panel' ? `${cell.day}:${cell.manga.id}x${cell.counts.join('+')}` : cell.kind === 'quiet' ? `${cell.day}` : `_${cell.span}`,
  );

describe('readingMonth', () => {
  it('joins days in a row with the same manga, and stops today', () => {
    const month = readingMonth([...read(1, 7, 3), ...read(2, 7), ...read(4, 9)], december, new Date(2026, 11, 5));
    expect(outline(month)).toEqual(['_1', '1:7x3+1', '3', '4:9x1', '5']);
    expect(month).toMatchObject({ rest: 1, chapters: 5, days: 3, top: { manga: { id: 7 }, chapters: 4 } });
  });

  it('starts another panel on Monday', () => {
    const month = readingMonth([...read(6, 7), ...read(7, 7)], december, new Date(2026, 11, 7));
    expect(outline(month).slice(-2)).toEqual(['6:7x1', '7:7x1']);
    expect(month.cells.at(-1)).toMatchObject({ repeat: 1 });
  });

  it('gives the day to the manga read most, counting them all', () => {
    const month = readingMonth([...read(1, 7), ...read(1, 9, 2)], december, new Date(2026, 11, 1));
    expect(outline(month)).toEqual(['_1', '1:9x3']);
  });

  it('shows whole the months that are over', () => {
    const month = readingMonth([], december, new Date(2027, 0, 3));
    expect(month.cells.at(-1)).toEqual({ kind: 'quiet', day: 31 });
    expect(month).toMatchObject({ rest: 3, top: null });
  });
});

describe('months', () => {
  it('cross the year', () => {
    expect(shiftMonth(december, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth({ year: 2027, month: 0 }, -1)).toEqual(december);
  });

  it('go from their first second to that of the next one', () => {
    const { from, to } = monthRange(december);
    expect(new Date(from * 1000).getDate()).toBe(1);
    expect(new Date(to * 1000).getMonth()).toBe(0);
  });
});
