import type { ReadingsBetweenQuery } from '../../graphql/generated/graphql';

export type Reading = ReadingsBetweenQuery['chapters']['nodes'][number];
export type ReadManga = Reading['manga'];

export interface DayCount {
  /** Of the panel's manga. */
  chapters: number;
  /** The rest of the mangas read that day, most read first. */
  others: { manga: ReadManga; chapters: number }[];
}

/** What takes up the calendar, in order. Columns go from Monday (0) to Sunday (6). */
export type MonthCell =
  | { kind: 'blank'; span: number }
  | { kind: 'quiet'; day: number }
  /** Days in a row, in the same week, in which this manga was the one read most. */
  | {
      kind: 'panel';
      day: number;
      manga: ReadManga;
      days: DayCount[];
      /** Earlier panels of the same manga and width kind (one day or several). */
      repeat: number;
    };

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

const chaptersText = (count: number) => `${count} ${count === 1 ? 'capítulo' : 'capítulos'}`;

/** What was read in a day, told from the panel's manga. */
export function dayText({ chapters, others }: DayCount): string {
  const own = chaptersText(chapters);
  const [first] = others;
  if (!first) return own;
  const rest = others.reduce((sum, item) => sum + item.chapters, 0);
  return `${own}, y ${rest} de ${others.length === 1 ? first.manga.title : `otros ${others.length} mangas`}`;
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

  for (let day = 1; day <= lastDay; day++) {
    const mangas = [...(byDay.get(day)?.values() ?? [])];
    if (mangas.length === 0) {
      cells.push({ kind: 'quiet', day });
      continue;
    }
    const [most, ...others] = mangas.sort((a, b) => b.count - a.count);
    if (!most) continue;
    const { manga } = most;
    const read: DayCount = {
      chapters: most.count,
      others: others.map((item) => ({ manga: item.manga, chapters: item.count })),
    };
    const previous = cells.at(-1);
    const monday = (offset + day - 1) % 7 === 0;
    if (!monday && previous?.kind === 'panel' && previous.manga.id === manga.id) {
      previous.days.push(read);
      continue;
    }
    cells.push({ kind: 'panel', day, manga, days: [read], repeat: 0 });
  }

  // Numbered once built: a panel only turns wide when the next day joins it.
  const drawn = new Map<string, number>();
  for (const cell of cells) {
    if (cell.kind !== 'panel') continue;
    const key = `${cell.manga.id}:${cell.days.length > 1}`;
    cell.repeat = drawn.get(key) ?? 0;
    drawn.set(key, cell.repeat + 1);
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
