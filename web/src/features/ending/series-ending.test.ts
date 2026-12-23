import { describe, expect, it } from 'vitest';
import {
  endingSentence,
  isSeriesFinished,
  readCount,
  readingSpan,
  volumeReadings,
} from './series-ending';

const NOW = new Date(2026, 11, 22, 20, 0);
const at = (month: number, day: number, year = 2026, hour = 12) =>
  String(Math.floor(new Date(year, month - 1, day, hour).getTime() / 1000));

let nextId = 1;
function chapter(number: number, readAt: string | null = null, extra: { id?: number; sourceOrder?: number; scanlator?: string } = {}) {
  const id = extra.id ?? nextId++;
  return {
    id,
    chapterNumber: number,
    sourceOrder: extra.sourceOrder ?? id,
    scanlator: extra.scanlator ?? null,
    isRead: readAt !== null,
    lastReadAt: readAt ?? '0',
  };
}
const series = (count: number, read: number) =>
  Array.from({ length: count }, (_, index) =>
    chapter(index + 1, index >= count - read ? at(12, 1) : null, { id: index + 1 }),
  );
const done = { status: 'COMPLETED' } as const;

describe('isSeriesFinished', () => {
  it('needs a series that is over', () => {
    const chapters = series(3, 3);
    expect(isSeriesFinished(done, chapters)).toBe(true);
    expect(isSeriesFinished({ status: 'PUBLISHING_FINISHED' }, chapters)).toBe(true);
    for (const status of ['ONGOING', 'CANCELLED', 'ON_HIATUS', 'UNKNOWN', 'LICENSED'] as const) {
      expect(isSeriesFinished({ status }, chapters)).toBe(false);
    }
    expect(isSeriesFinished(done, [])).toBe(false);
  });

  it('needs the last chapter, which may be the one just read', () => {
    const chapters = [chapter(1, at(12, 1), { id: 1 }), chapter(2, null, { id: 2 })];
    expect(isSeriesFinished(done, chapters)).toBe(false);
    expect(isSeriesFinished(done, chapters, 2)).toBe(true);
    // Listed in any order: the last one is the one of highest source order.
    expect(isSeriesFinished(done, [...chapters].reverse(), 2)).toBe(true);
  });

  it('needs 90 % of the chapters', () => {
    expect(isSeriesFinished(done, series(10, 9))).toBe(true);
    expect(isSeriesFinished(done, series(10, 8))).toBe(false);
    expect(isSeriesFinished(done, series(10, 8), 1)).toBe(true);
  });

  it('counts the scanlations of a chapter once', () => {
    const chapters = [
      chapter(1, at(12, 1), { id: 1 }),
      chapter(1, null, { id: 2 }),
      chapter(1, null, { id: 3 }),
      chapter(1.5, at(12, 2), { id: 4 }),
    ];
    expect(isSeriesFinished(done, chapters)).toBe(true);
    expect(readCount(chapters, undefined)).toBe(2);
  });

  it('takes the last chapter as read when a copy of it is', () => {
    const chapters = [
      chapter(1, at(12, 1), { id: 1, scanlator: 'A' }),
      chapter(2, null, { id: 2, scanlator: 'A' }),
      chapter(2, null, { id: 3, scanlator: 'B' }),
    ];
    expect(isSeriesFinished(done, chapters)).toBe(false);
    expect(isSeriesFinished(done, chapters, 2)).toBe(true);
    expect(isSeriesFinished(done, [chapters[0]!, { ...chapters[1]!, isRead: true }, chapters[2]!])).toBe(true);
  });

  it('counts the ones without a number one by one', () => {
    const chapters = [chapter(-1, null, { id: 1 }), chapter(-1, at(12, 1), { id: 2 })];
    expect(isSeriesFinished(done, chapters)).toBe(false);
    expect(readCount(chapters, 1)).toBe(2);
  });
});

describe('readingSpan', () => {
  it('counts calendar days, both included', () => {
    const chapters = [chapter(1, at(11, 6, 2026, 23)), chapter(2, at(12, 22, 2026, 1))];
    expect(readingSpan(chapters, undefined, NOW)?.days).toBe(47);
    expect(readingSpan([chapter(1, at(3, 3))], undefined, NOW)?.days).toBe(1);
  });

  it('takes the chapter just read as read now', () => {
    const chapters = [chapter(1, at(12, 20), { id: 1 }), chapter(2, at(1, 1), { id: 2 })];
    expect(readingSpan(chapters, 2, NOW)).toMatchObject({ end: NOW, days: 3 });
  });

  it('says nothing when too few have a date', () => {
    const dated = [chapter(1, at(12, 1)), chapter(2, at(12, 2)), chapter(3, at(12, 3))];
    expect(readingSpan([...dated, chapter(4, '0'), chapter(5, '0')], undefined, NOW)).not.toBeNull();
    expect(readingSpan([...dated, chapter(4, '0'), chapter(5, '0'), chapter(6, '0')], undefined, NOW)).toBeNull();
    expect(readingSpan([], undefined, NOW)).toBeNull();
  });
});

describe('endingSentence', () => {
  const span = (start: Date, end: Date, days: number) => ({ start, end, days });
  const text = (pieces: { text: string }[]) => pieces.map((piece) => piece.text).join('');

  it('tells how long it took', () => {
    const pieces = endingSentence(127, span(new Date(2026, 10, 6), NOW, 47), NOW);
    expect(text(pieces)).toBe('127 capítulos en 47 días. Empezaste el 6 de noviembre y has acabado hoy.');
    expect(pieces.filter((piece) => piece.strong).map((piece) => piece.text)).toEqual([
      '127 capítulos',
      '47 días.',
      '6 de noviembre',
      'hoy.',
    ]);
  });

  it('names the last day when it was not today, and other years', () => {
    expect(text(endingSentence(3, span(new Date(2025, 10, 6), new Date(2026, 11, 20), 410), NOW))).toBe(
      '3 capítulos en 410 días. Empezaste el 6 de noviembre de 2025 y acabaste el 20 de diciembre.',
    );
  });

  it('has its own words for one day and one chapter', () => {
    expect(text(endingSentence(12, span(NOW, NOW, 1), NOW))).toBe('12 capítulos en un solo día, hoy.');
    const march = new Date(2026, 2, 3);
    expect(text(endingSentence(1, span(march, march, 1), NOW))).toBe('Un capítulo en un solo día, el 3 de marzo.');
    expect(text(endingSentence(127, null, NOW))).toBe('127 capítulos.');
  });
});

describe('volumeReadings', () => {
  const volume = (first: number, last: number) => ({ chapters: [first, last] as [number, number] });
  const captions = (...dates: (string | null)[]) =>
    volumeReadings(
      [volume(1, dates.length)],
      dates.map((date, index) => chapter(index + 1, date)),
      undefined,
      NOW,
    ).readings[0]?.caption;

  it('words the days of each volume', () => {
    expect(captions(at(11, 28), at(11, 28))).toBe('Del tirón, el 28 de noviembre.');
    expect(captions(at(11, 28))).toBe('El 28 de noviembre.');
    expect(captions(at(11, 15), at(11, 14))).toBe('El 14 y el 15 de noviembre.');
    expect(captions(at(11, 30), at(12, 1))).toBe('El 30 de noviembre y el 1 de diciembre.');
    expect(captions(at(11, 6), at(11, 7), at(11, 8))).toBe('Del 6 al 8 de noviembre.');
    expect(captions(at(11, 28), at(11, 30), at(12, 3))).toBe('Del 28 de noviembre al 3 de diciembre.');
    expect(captions(at(11, 14, 2025), at(11, 15, 2025))).toBe('El 14 y el 15 de noviembre de 2025.');
    expect(captions(at(12, 31, 2025), at(1, 1))).toBe('El 31 de diciembre de 2025 y el 1 de enero.');
  });

  it('needs a date for half of the chapters of the volume', () => {
    expect(captions(at(11, 28), null)).toBe('El 28 de noviembre.');
    expect(captions(at(11, 28), null, '0')).toBeNull();
  });

  it('merges scanlations and takes decimals in the range', () => {
    const chapters = [chapter(1, at(11, 28)), chapter(1, at(11, 28)), chapter(1.5, at(11, 28)), chapter(9, at(11, 1))];
    const { readings } = volumeReadings([volume(1, 2), { chapters: null }], chapters, undefined, NOW);
    expect(readings[0]).toMatchObject({ chapters: 2, days: 1 });
    expect(readings[1]?.caption).toBeNull();
  });

  it('picks the fastest one: fewest days, then most chapters, then the last', () => {
    const chapters = [
      chapter(1, at(11, 1)),
      chapter(2, at(11, 2)),
      chapter(3, at(11, 3)),
      chapter(4, at(11, 3)),
      chapter(5, at(11, 4)),
      chapter(6, at(11, 4)),
    ];
    const fastest = (volumes: { chapters: [number, number] }[]) =>
      volumeReadings(volumes, chapters, undefined, NOW).fastest;
    expect(fastest([volume(1, 2), volume(3, 4), volume(5, 5)])).toBe(1);
    expect(fastest([volume(1, 2), volume(3, 4), volume(5, 6)])).toBe(2);
    expect(fastest([volume(20, 30)])).toBe(0);
  });
});
