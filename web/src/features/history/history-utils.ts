import type { ReadingHistoryQuery } from '../../graphql/generated/graphql';

export type HistoryChapter = ReadingHistoryQuery['chapters']['nodes'][number];

/** Chapters of one manga read in a row: the last one, and how many more there were. */
export interface HistoryEntry {
  chapter: HistoryChapter;
  more: number;
}

export interface HistoryDay {
  /** Local calendar day, "2026-12-22". */
  day: string;
  entries: HistoryEntry[];
}

const pad = (value: number) => String(value).padStart(2, '0');

export function localDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * History by days, from chapters sorted from last to first. Reading ten chapters in a
 * row is one entry, not ten (same rule as Android, HistoryRows.kt).
 */
export function groupHistory(chapters: readonly HistoryChapter[]): HistoryDay[] {
  const days: HistoryDay[] = [];
  const seen = new Set<number>();
  for (const chapter of chapters) {
    // Reading while paging shifts the offsets, so a chapter can come twice.
    if (seen.has(chapter.id)) continue;
    seen.add(chapter.id);
    const day = localDay(new Date(Number(chapter.lastReadAt) * 1000));
    let current = days.at(-1);
    if (current?.day !== day) {
      current = { day, entries: [] };
      days.push(current);
    }
    const last = current.entries.at(-1);
    if (last && last.chapter.manga.id === chapter.manga.id) last.more += 1;
    else current.entries.push({ chapter, more: 0 });
  }
  return days;
}

const sameYear = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const otherYear = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });

const dayMonth = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' });

/** «6 de noviembre», with the year when it is not the current one. */
export function longDate(date: Date, now: Date): string {
  return (date.getFullYear() === now.getFullYear() ? dayMonth : otherYear).format(date);
}

export function dayLabel(day: string, now: Date): string {
  if (day === localDay(now)) return 'Hoy';
  if (day === localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Ayer';
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  const text = (year === now.getFullYear() ? sameYear : otherYear).format(new Date(year, month - 1, date));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Capítulo 12 y 3 más", with the page when it was left half read. */
export function entryLabel({ chapter, more }: HistoryEntry): string {
  if (more > 0) return `${chapter.name} y ${more} más`;
  if (chapter.isRead || chapter.lastPageRead === 0) return chapter.name;
  const total = chapter.pageCount > 0 ? ` de ${chapter.pageCount}` : '';
  return `${chapter.name} · Página ${chapter.lastPageRead + 1}${total}`;
}
