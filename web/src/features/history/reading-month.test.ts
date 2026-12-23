import { describe, expect, it } from 'vitest';
import { type Reading, dayText, monthRange, readingMonth, shiftMonth } from './reading-month';

const december = { year: 2026, month: 11 }; // The 1st is a Tuesday.
let nextId = 1;
const read = (day: number, mangaId: number, times = 1): Reading[] =>
  Array.from({ length: times }, (_, index) => ({
    id: nextId++,
    lastReadAt: String(new Date(2026, 11, day, 20, index).getTime() / 1000),
    manga: { id: mangaId, title: `Manga ${mangaId}`, thumbnailUrl: null, meta: [] },
  }));
const outline = (month: ReturnType<typeof readingMonth>) =>
  month.cells.map((cell) =>
    cell.kind === 'panel' ? `${cell.day}:${cell.manga.id}x${cell.days.map((day) => day.chapters).join('+')}` : cell.kind === 'quiet' ? `${cell.day}` : `_${cell.span}`,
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

  it('gives the day to the manga read most, keeping the others apart', () => {
    const month = readingMonth([...read(1, 7), ...read(1, 9, 2)], december, new Date(2026, 11, 1));
    expect(outline(month)).toEqual(['_1', '1:9x2']);
    expect(month.cells.at(-1)).toMatchObject({ days: [{ chapters: 2, others: [{ manga: { id: 7 }, chapters: 1 }] }] });
  });

  it('numbers wide and single panels apart', () => {
    const readings = [1, 2, 4, 8, 9, 11].flatMap((day) => read(day, 7));
    const month = readingMonth(readings, december, new Date(2026, 11, 11));
    const panels = month.cells.flatMap((cell) => (cell.kind === 'panel' ? [[cell.days.length, cell.repeat]] : []));
    expect(panels).toEqual([[2, 0], [1, 0], [2, 1], [1, 1]]);
  });

  it('shows whole the months that are over', () => {
    const month = readingMonth([], december, new Date(2027, 0, 3));
    expect(month.cells.at(-1)).toEqual({ kind: 'quiet', day: 31 });
    expect(month).toMatchObject({ rest: 3, top: null });
  });
});

describe('dayText', () => {
  const other = (title: string, chapters: number) => ({ manga: { id: nextId++, title, thumbnailUrl: null, meta: [] }, chapters });

  it('counts the chapters of the panel and, apart, the rest', () => {
    expect(dayText({ chapters: 4, others: [] })).toBe('4 capítulos');
    expect(dayText({ chapters: 1, others: [] })).toBe('1 capítulo');
    expect(dayText({ chapters: 4, others: [other('Chainsaw Man', 2)] })).toBe('4 capítulos, y 2 de Chainsaw Man');
    expect(dayText({ chapters: 4, others: [other('A', 3), other('B', 2)] })).toBe('4 capítulos, y 5 de otros 2 mangas');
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
