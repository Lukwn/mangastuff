import type { ReadingsBetweenQuery } from '../../graphql/generated/graphql';

export type Reading = ReadingsBetweenQuery['chapters']['nodes'][number];
export type ReadManga = Reading['manga'];

/** What takes up the calendar, in order. Columns go from Monday (0) to Sunday (6). */
export type MonthCell =
  | { kind: 'blank'; span: number }
  | { kind: 'quiet'; day: number }
  /** Days in a row, in the same week, in which this manga was the one read most. */
  | { kind: 'panel'; day: number; manga: ReadManga; counts: number[]; /** Earlier panels of the same manga. */ repeat: number };

export interface ReadingMonth {
  cells: MonthCell[];
  /** Columns left over in the last row. */
  rest: number;
  chapters: number;
  days: number;
  top: { manga: ReadManga; chapters: number } | null;
}

export interface MonthRef {
  year: number;
  /** From 0. */
  month: number;
}

export function shiftMonth({ year, month }: MonthRef, by: number): MonthRef {
  const date = new Date(year, month + by, 1);
  return { year: date.getFullYear(), month: date.getMonth() };
}

/** Limits of a month in Unix seconds, local time. */
export function monthRange({ year, month }: MonthRef): { from: number; to: number } {
  const seconds = (date: Date) => Math.floor(date.getTime() / 1000);
  return { from: seconds(new Date(year, month, 1)), to: seconds(new Date(year, month + 1, 1)) };
}

/** A month as a page of panels: reading the same manga for days draws one wide panel. */
export function readingMonth(readings: readonly Reading[], ref: MonthRef, today: Date): ReadingMonth {
  const byDay = new Map<number, Map<number, { manga: ReadManga; count: number }>>();
  const byManga = new Map<number, { manga: ReadManga; chapters: number }>();
  for (const { lastReadAt, manga } of readings) {
    const day = new Date(Number(lastReadAt) * 1000).getDate();
    const mangas = byDay.get(day) ?? new Map<number, { manga: ReadManga; count: number }>();
    byDay.set(day, mangas);
    const entry = mangas.get(manga.id) ?? { manga, count: 0 };
    entry.count += 1;
    mangas.set(manga.id, entry);
    const total = byManga.get(manga.id) ?? { manga, chapters: 0 };
    total.chapters += 1;
    byManga.set(manga.id, total);
  }

  const current = today.getFullYear() === ref.year && today.getMonth() === ref.month;
  const lastDay = current ? today.getDate() : new Date(ref.year, ref.month + 1, 0).getDate();
  const offset = (new Date(ref.year, ref.month, 1).getDay() + 6) % 7;
  const cells: MonthCell[] = offset > 0 ? [{ kind: 'blank', span: offset }] : [];
  const drawn = new Map<number, number>();

  for (let day = 1; day <= lastDay; day++) {
    const mangas = [...(byDay.get(day)?.values() ?? [])];
    if (mangas.length === 0) {
      cells.push({ kind: 'quiet', day });
      continue;
    }
    const { manga } = mangas.reduce((most, item) => (item.count > most.count ? item : most));
    const count = mangas.reduce((sum, item) => sum + item.count, 0);
    const previous = cells.at(-1);
    const monday = (offset + day - 1) % 7 === 0;
    if (!monday && previous?.kind === 'panel' && previous.manga.id === manga.id) {
      previous.counts.push(count);
      continue;
    }
    const repeat = drawn.get(manga.id) ?? 0;
    drawn.set(manga.id, repeat + 1);
    cells.push({ kind: 'panel', day, manga, counts: [count], repeat });
  }

  return {
    cells,
    rest: (7 - ((offset + lastDay) % 7)) % 7,
    chapters: readings.length,
    days: byDay.size,
    top: [...byManga.values()].reduce<ReadingMonth['top']>(
      (most, item) => (most === null || item.chapters > most.chapters ? item : most),
      null,
    ),
  };
}
