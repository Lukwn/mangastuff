import { describe, expect, it } from 'vitest';
import {
  type IssueChapter,
  type IssueManga,
  type IssueRecord,
  chaptersAhead,
  composeIssue,
  entryOf,
  isNewIssueDue,
  issueCandidates,
  lastSunday,
  openedIssue,
  parseIssueRecord,
  placeIn,
  recordOf,
  seriesLeft,
} from './weekly-issue';

/** A Wednesday; the Sunday before is the 20th. */
const NOW = new Date(2026, 11, 23, 12);
const seconds = (date: Date) => Math.floor(date.getTime() / 1000);
const FRESH = String(seconds(new Date(2026, 11, 19)));
const OLD = String(seconds(new Date(2026, 10, 1)));

const manga = (id: number, extra: Partial<IssueManga> = {}): IssueManga => ({
  id,
  unreadCount: 1,
  meta: [],
  latestReadChapter: { chapterNumber: 10, sourceOrder: 10 },
  lastReadChapter: { lastReadAt: '1700000000', scanlator: null },
  ...extra,
});

const chapter = (id: number, mangaId: number, order = 11, extra: Partial<IssueChapter> = {}): IssueChapter => ({
  id,
  mangaId,
  chapterNumber: order,
  sourceOrder: order,
  scanlator: null,
  isRead: false,
  fetchedAt: FRESH,
  ...extra,
});

const record = (extra: Partial<IssueRecord> = {}): IssueRecord => ({
  number: 3,
  openedAt: seconds(new Date(2026, 11, 14)),
  series: [{ manga: 1, chapters: [101] }],
  leads: [],
  ...extra,
});

const two = [manga(1), manga(2)];
const chapters = [chapter(101, 1), chapter(201, 2)];
const ids = (issue: ReturnType<typeof composeIssue>) => issue?.series.map((series) => series.manga.id);

describe('lastSunday and isNewIssueDue', () => {
  it('starts the week on Sunday at midnight', () => {
    const sunday = new Date(2026, 11, 20);
    expect(lastSunday(NOW)).toEqual(sunday);
    expect(lastSunday(new Date(2026, 11, 20, 0, 0, 0))).toEqual(sunday);
    expect(lastSunday(new Date(2026, 11, 26, 23, 59, 59))).toEqual(sunday);
    expect(lastSunday(new Date(2026, 11, 27))).toEqual(new Date(2026, 11, 27));
  });

  it('is due without a record or with one from before Sunday', () => {
    expect(isNewIssueDue(null, NOW)).toBe(true);
    expect(isNewIssueDue(record({ openedAt: seconds(new Date(2026, 11, 19, 23, 59)) }), NOW)).toBe(true);
    expect(isNewIssueDue(record({ openedAt: seconds(new Date(2026, 11, 20)) }), NOW)).toBe(false);
    expect(composeIssue(two, chapters, record({ openedAt: seconds(NOW) }), NOW)).toBeNull();
  });
});

describe('composeIssue', () => {
  it('starts with number 1, dated on Sunday', () => {
    const issue = composeIssue(two, chapters, null, NOW);
    expect(issue).toMatchObject({ number: 1, date: new Date(2026, 11, 20), record: null });
    expect(ids(issue)).toEqual([1, 2]);
  });

  it('needs two series', () => {
    expect(composeIssue([manga(1)], chapters, null, NOW)).toBeNull();
  });

  it('needs something fetched since the previous issue', () => {
    const stale = [chapter(101, 1, 11, { fetchedAt: OLD }), chapter(201, 2, 11, { fetchedAt: OLD })];
    expect(composeIssue(two, stale, null, NOW)).toBeNull();
    expect(composeIssue(two, chapters, record(), NOW)?.number).toBe(4);
    const before = [chapter(101, 1, 11, { fetchedAt: String(seconds(new Date(2026, 11, 13))) }), chapter(201, 2)];
    expect(composeIssue(two, before, record(), NOW)).toBeNull();
  });

  it('leaves out who is not up to date, not started or gathering', () => {
    const library = [
      ...two,
      manga(3, { lastReadChapter: null }),
      manga(4, { unreadCount: 31 }),
      manga(5, { meta: [{ key: 'lector.batch', value: '5' }] }),
      manga(6, { unreadCount: 0 }),
      manga(7, { unreadCount: 5 }),
    ];
    expect(issueCandidates(library).map(({ id }) => id)).toEqual([1, 2, 7]);
    const five = [11, 12, 13, 14, 15].map((order) => chapter(700 + order, 7, order));
    expect(ids(composeIssue(library, [...chapters, ...five], null, NOW))).toEqual([1, 2]);
    expect(ids(composeIssue(library, [...chapters, ...five.slice(1)], null, NOW))).toEqual([1, 2, 7]);
  });

  it('puts first the furthest read, resting the last leads', () => {
    const far = manga(2, { latestReadChapter: { chapterNumber: 80, sourceOrder: 10 } });
    const third = manga(3, { latestReadChapter: { chapterNumber: 5, sourceOrder: 10 } });
    const all = [...chapters, chapter(301, 3)];
    const library = [manga(1), far, third];
    expect(ids(composeIssue(library, all, null, NOW))).toEqual([2, 1, 3]);
    expect(ids(composeIssue(library, all, record({ leads: [2] }), NOW))).toEqual([1, 2, 3]);
    expect(ids(composeIssue(library, all, record({ leads: [2, 1] }), NOW))).toEqual([3, 2, 1]);
    // With two series only the latest one rests.
    expect(ids(composeIssue([manga(1), far], chapters, record({ leads: [2, 1] }), NOW))).toEqual([1, 2]);
  });
});

describe('chaptersAhead', () => {
  it('ignores gaps before the furthest read and what is read', () => {
    const ahead = chaptersAhead(manga(1), [
      chapter(1, 1, 4),
      chapter(3, 1, 12),
      chapter(2, 1, 11),
      chapter(4, 1, 13, { isRead: true }),
    ]);
    expect(ahead.map(({ id }) => id)).toEqual([2, 3]);
  });

  it('takes each chapter once, by the group being read', () => {
    const copies = [chapter(1, 1, 11, { scanlator: 'A' }), chapter(2, 1, 12, { scanlator: 'B', chapterNumber: 11 })];
    const reading = (scanlator: string) => manga(1, { lastReadChapter: { lastReadAt: '1', scanlator } });
    expect(chaptersAhead(reading('B'), copies).map(({ id }) => id)).toEqual([2]);
    expect(chaptersAhead(reading('C'), copies).map(({ id }) => id)).toEqual([1]);
  });
});

describe('records', () => {
  it('reads only whole ones', () => {
    const whole = record();
    expect(parseIssueRecord(JSON.stringify(whole))).toEqual(whole);
    for (const value of [
      undefined,
      '',
      'nope',
      'null',
      '{"number":1}',
      JSON.stringify({ ...whole, number: 0 }),
      JSON.stringify({ ...whole, series: [{ manga: 1, chapters: [] }] }),
      JSON.stringify({ ...whole, leads: ['1'] }),
    ]) {
      expect(parseIssueRecord(value)).toBeNull();
    }
  });

  it('writes down what was opened and remembers two leads', () => {
    const issue = composeIssue(two, chapters, null, NOW)!;
    expect(recordOf(issue, record({ leads: [9, 8] }), NOW)).toEqual({
      number: 1,
      openedAt: seconds(NOW),
      series: [
        { manga: 1, chapters: [101] },
        { manga: 2, chapters: [201] },
      ],
      leads: [1, 9],
    });
  });

  it('opens what is still in the library', () => {
    const saved = record({
      series: [
        { manga: 9, chapters: [901] },
        { manga: 1, chapters: [101, 102] },
      ],
    });
    const issue = openedIssue(saved, two, [chapter(101, 1, 11, { isRead: true }), chapter(901, 9)])!;
    expect(ids(issue)).toEqual([1]);
    expect(issue.series[0]!.chapters.map(({ id }) => id)).toEqual([101]);
    expect(seriesLeft(issue)).toEqual([]);
    expect(entryOf(issue.series[0]!).id).toBe(101);
    expect(openedIssue(saved, [], chapters)).toBeNull();
  });
});

describe('placeIn', () => {
  const issue = composeIssue(two, [...chapters, chapter(102, 1, 12)], null, NOW)!;

  it('gives the neighbours in the series and the series that follows', () => {
    const first = placeIn(issue, 101)!;
    expect([first.previous?.id, first.next?.id, first.nextSeries?.manga.id]).toEqual([undefined, 102, 2]);
    const last = placeIn(issue, 201)!;
    expect([last.previous, last.next, last.nextSeries]).toEqual([undefined, undefined, undefined]);
    expect(entryOf(issue.series[0]!).id).toBe(101);
    expect(placeIn(issue, 5)).toBeNull();
  });
});
