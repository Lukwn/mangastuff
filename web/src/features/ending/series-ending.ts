import type { ChapterListItemFragment, MangaStatus } from '../../graphql/generated/graphql';
import { localDay, longDate } from '../history/history-utils';
import { copiesOf } from '../manga/chapter-copies';

type Chapter = Pick<ChapterListItemFragment, 'id' | 'chapterNumber' | 'sourceOrder' | 'scanlator' | 'isRead' | 'lastReadAt'>;

// Android has the same in ui/ending/SeriesEnding.kt: change both together.
/** Read share of the chapters from which having read the last one counts as having finished. */
const MIN_READ_SHARE = 0.9;
/** With fewer dates than this share, the dates say nothing of the whole. */
const MIN_DATED_SHARE = 0.6;
const DAY_MS = 24 * 60 * 60_000;

interface Distinct {
  /** Negative when the source does not number it. */
  number: number;
  read: boolean;
  /** Seconds; 0 if unknown. */
  readAt: number;
}

/** One entry per chapter: several scanlations of a number are the same one, read if any is. */
function distinctChapters(chapters: readonly Chapter[], justRead: number | undefined, now: Date): Distinct[] {
  const byKey = new Map<string, Distinct>();
  for (const chapter of chapters) {
    const number = chapter.chapterNumber;
    const key = number >= 0 ? `n${number}` : `i${chapter.id}`;
    const entry = byKey.get(key) ?? { number, read: false, readAt: 0 };
    byKey.set(key, entry);
    const fresh = chapter.id === justRead;
    if (!fresh && !chapter.isRead) continue;
    entry.read = true;
    const readAt = fresh ? now.getTime() / 1000 : Number(chapter.lastReadAt);
    entry.readAt = Math.max(entry.readAt, readAt);
  }
  return [...byKey.values()];
}

export function isSeriesFinished(
  manga: { status: MangaStatus },
  chapters: readonly Chapter[],
  justRead?: number,
): boolean {
  if (manga.status !== 'COMPLETED' && manga.status !== 'PUBLISHING_FINISHED') return false;
  const last = chapters.reduce<Chapter | null>(
    (highest, chapter) => (highest === null || chapter.sourceOrder > highest.sourceOrder ? chapter : highest),
    null,
  );
  if (!last) return false;
  // Read by any group counts.
  if (![last, ...copiesOf(chapters, last)].some((chapter) => chapter.isRead || chapter.id === justRead)) return false;
  const distinct = distinctChapters(chapters, justRead, new Date(0));
  return distinct.filter((chapter) => chapter.read).length >= distinct.length * MIN_READ_SHARE;
}

export function readCount(chapters: readonly Chapter[], justRead: number | undefined): number {
  return distinctChapters(chapters, justRead, new Date(0)).filter((chapter) => chapter.read).length;
}

export interface ReadingSpan {
  start: Date;
  end: Date;
  /** Calendar days, both included. */
  days: number;
}

/** Calendar day as a number, free of daylight saving. */
const dayNumber = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;

export function readingSpan(chapters: readonly Chapter[], justRead: number | undefined, now: Date): ReadingSpan | null {
  const read = distinctChapters(chapters, justRead, now).filter((chapter) => chapter.read);
  const dates = read.filter((chapter) => chapter.readAt > 0).map((chapter) => chapter.readAt * 1000);
  if (dates.length === 0 || dates.length < read.length * MIN_DATED_SHARE) return null;
  const start = new Date(Math.min(...dates));
  const end = new Date(Math.max(...dates));
  return { start, end, days: dayNumber(end) - dayNumber(start) + 1 };
}

export interface SentencePiece {
  text: string;
  strong: boolean;
}

const strong = (text: string): SentencePiece => ({ text, strong: true });
const plain = (text: string): SentencePiece => ({ text, strong: false });

export function endingSentence(count: number, span: ReadingSpan | null, now: Date): SentencePiece[] {
  const chapters = count === 1 ? 'Un capítulo' : `${count} capítulos`;
  if (!span) return [strong(`${chapters}.`)];
  const today = localDay(span.end) === localDay(now);
  const end = today ? 'hoy.' : `${longDate(span.end, now)}.`;
  if (span.days === 1) {
    return [strong(chapters), plain(' en '), strong('un solo día,'), plain(today ? ' ' : ' el '), strong(end)];
  }
  return [
    strong(chapters),
    plain(' en '),
    strong(`${span.days} días.`),
    plain(' Empezaste el '),
    strong(longDate(span.start, now)),
    plain(today ? ' y has acabado ' : ' y acabaste el '),
    strong(end),
  ];
}

export interface VolumeReading {
  caption: string | null;
  /** Calendar days it took, and chapters of it with a date. */
  days: number;
  chapters: number;
}

/** «Del tirón, el 28 de noviembre.», «Del 6 al 8 de noviembre.»… */
function caption(days: readonly Date[], chapters: number, now: Date): string {
  const first = days[0]!;
  const last = days.at(-1)!;
  if (days.length === 1) return `${chapters > 1 ? 'Del tirón, el' : 'El'} ${longDate(first, now)}.`;
  const sameMonth = first.getFullYear() === last.getFullYear() && first.getMonth() === last.getMonth();
  const from = sameMonth ? String(first.getDate()) : longDate(first, now);
  const to = longDate(last, now);
  return days.length === 2 ? `El ${from} y el ${to}.` : `Del ${from} al ${to}.`;
}

/** When each volume was read, in the order given, and which one went fastest. */
export function volumeReadings(
  volumes: readonly { chapters: [number, number] | null }[],
  chapters: readonly Chapter[],
  justRead: number | undefined,
  now: Date,
): { readings: VolumeReading[]; fastest: number } {
  const distinct = distinctChapters(chapters, justRead, now);
  const readings = volumes.map(({ chapters: range }): VolumeReading => {
    const inside = range
      ? distinct.filter(({ number }) => number >= 0 && number >= range[0] && number <= range[1])
      : [];
    const dated = inside.filter((chapter) => chapter.read && chapter.readAt > 0);
    if (dated.length === 0 || dated.length * 2 < inside.length) return { caption: null, days: 0, chapters: 0 };
    const byDay = new Map(
      dated
        .map((chapter) => new Date(chapter.readAt * 1000))
        .sort((a, b) => a.getTime() - b.getTime())
        .map((date) => [localDay(date), date]),
    );
    return { caption: caption([...byDay.values()], dated.length, now), days: byDay.size, chapters: dated.length };
  });

  let fastest = -1;
  readings.forEach((reading, index) => {
    const best = readings[fastest];
    if (reading.caption === null) return;
    if (!best || reading.days < best.days || (reading.days === best.days && reading.chapters >= best.chapters)) {
      fastest = index;
    }
  });
  return { readings, fastest: Math.max(fastest, 0) };
}
