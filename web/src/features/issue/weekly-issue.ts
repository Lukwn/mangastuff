import { isCopy } from '../manga/chapter-copies';
import { batchSize } from '../manga/chapter-batch';

/**
 * «El número de la semana»: every Sunday, the new chapters of the series that are up to date, as an
 * issue of a magazine. It is made from what the library has, and written down (`lector.issue`) when
 * it is opened, so that it does not change while it is being read, on any device.
 * Android has the same rules in `data/library/WeeklyIssue.kt`: change both together.
 */
export const ISSUE_META = 'lector.issue';
/** With fewer there is no issue: it waits for the next Sunday and goes on gathering. */
const MIN_SERIES = 2;
const MAX_SERIES = 12;
/** With more to read, a series is not up to date. */
const MAX_CHAPTERS = 4;
/** Before asking for its chapters: the count includes gaps and copies by other groups. */
const MAX_UNREAD = 30;
/** Series that have just had the front page and give way to others. */
const LEAD_REST = 2;
const WEEK_S = 7 * 86_400;

export interface IssueManga {
  id: number;
  unreadCount: number;
  meta: readonly { key: string; value: string }[];
  /** The furthest one finished. */
  latestReadChapter?: { chapterNumber: number; sourceOrder: number } | null;
  /** The last one opened; `lastReadAt` in seconds. */
  lastReadChapter?: { lastReadAt: string; scanlator?: string | null } | null;
}

export interface IssueChapter {
  id: number;
  mangaId: number;
  chapterNumber: number;
  sourceOrder: number;
  scanlator: string | null;
  isRead: boolean;
  /** In seconds. */
  fetchedAt: string;
}

/** What is kept in the account. */
export interface IssueRecord {
  number: number;
  /** In seconds. */
  openedAt: number;
  series: { manga: number; chapters: number[] }[];
  /** Mangas of the last front pages, the latest first. */
  leads: number[];
}

export interface IssueSeries<M extends IssueManga, C extends IssueChapter> {
  manga: M;
  /** In reading order; never empty. */
  chapters: C[];
}

export interface Issue<M extends IssueManga, C extends IssueChapter> {
  number: number;
  /** The Sunday it came out. */
  date: Date;
  /** The one on the front page first. */
  series: IssueSeries<M, C>[];
  /** Null until it is opened. */
  record: IssueRecord | null;
}

const isId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

/** Null for anything that is not a whole record. */
export function parseIssueRecord(value: string | undefined): IssueRecord | null {
  if (!value) return null;
  try {
    const { number, openedAt, series, leads } = JSON.parse(value) as Partial<IssueRecord>;
    if (!isId(number) || !isId(openedAt) || !Array.isArray(series) || !Array.isArray(leads)) return null;
    const whole = series.every(
      (item) => isId(item?.manga) && Array.isArray(item.chapters) && item.chapters.length > 0 && item.chapters.every(isId),
    );
    return whole && leads.every(isId) ? { number, openedAt, series, leads } : null;
  } catch {
    return null;
  }
}

/** The Sunday that starts at or before `now`, at midnight, local time. */
export function lastSunday(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
}

/** An issue a week at most. */
export function isNewIssueDue(record: IssueRecord | null, now: Date): boolean {
  return record === null || record.openedAt * 1000 < lastSunday(now).getTime();
}

/** Series that may be in the next issue, before knowing their chapters: started, few unread, not gathering. */
export function issueCandidates<M extends IssueManga>(library: readonly M[]): M[] {
  return library.filter(
    (manga) =>
      manga.unreadCount > 0 &&
      manga.unreadCount <= MAX_UNREAD &&
      Number(manga.lastReadChapter?.lastReadAt ?? 0) > 0 &&
      batchSize(manga.meta) === 0,
  );
}

/** What there is to read of a series, each chapter once, by the group being read when it can be. */
export function chaptersAhead<C extends IssueChapter>(manga: IssueManga, chapters: readonly C[]): C[] {
  const reached = manga.latestReadChapter?.sourceOrder ?? -1;
  const group = manga.lastReadChapter?.scanlator?.trim() ?? '';
  const ahead = chapters
    .filter((chapter) => chapter.mangaId === manga.id && !chapter.isRead && chapter.sourceOrder > reached)
    .sort((a, b) => a.sourceOrder - b.sourceOrder);
  const chosen: C[] = [];
  for (const chapter of ahead) {
    const twin = chosen.findIndex((other) => isCopy(other, chapter));
    if (twin < 0) chosen.push(chapter);
    else if (group !== '' && chapter.scanlator?.trim() === group) chosen[twin] = chapter;
  }
  return chosen;
}

/** The issue that has just come out; null while there is not enough for one. `chapters`: the unread ones. */
export function composeIssue<M extends IssueManga, C extends IssueChapter>(
  library: readonly M[],
  chapters: readonly C[],
  previous: IssueRecord | null,
  now: Date,
): Issue<M, C> | null {
  if (!isNewIssueDue(previous, now)) return null;
  const date = lastSunday(now);
  const since = previous?.openedAt ?? date.getTime() / 1000 - WEEK_S;
  const series = issueCandidates(library)
    .map((manga) => ({ manga, chapters: chaptersAhead(manga, chapters) }))
    .filter(
      (item) =>
        item.chapters.length > 0 &&
        item.chapters.length <= MAX_CHAPTERS &&
        item.chapters.some((chapter) => Number(chapter.fetchedAt) > since),
    )
    .sort((a, b) => weight(b.manga) - weight(a.manga) || a.manga.id - b.manga.id)
    .slice(0, MAX_SERIES);
  if (series.length < MIN_SERIES) return null;

  const resting = (previous?.leads ?? []).slice(0, Math.min(LEAD_REST, series.length - 1));
  const lead = series.findIndex((item) => !resting.includes(item.manga.id));
  series.unshift(...series.splice(lead, 1));
  return { number: (previous?.number ?? 0) + 1, date, series, record: null };
}

/** How far into it. */
const weight = (manga: IssueManga) => manga.latestReadChapter?.chapterNumber ?? 0;

/** What to write down when it is opened. */
export function recordOf(issue: Issue<IssueManga, IssueChapter>, previous: IssueRecord | null, now: Date): IssueRecord {
  const lead = issue.series[0]!.manga.id;
  return {
    number: issue.number,
    openedAt: Math.floor(now.getTime() / 1000),
    series: issue.series.map(({ manga, chapters }) => ({ manga: manga.id, chapters: chapters.map(({ id }) => id) })),
    leads: [lead, ...(previous?.leads ?? []).filter((id) => id !== lead)].slice(0, LEAD_REST),
  };
}

/** An issue already opened, without what is no longer in the library; null if nothing is left. */
export function openedIssue<M extends IssueManga, C extends IssueChapter>(
  record: IssueRecord,
  library: readonly M[],
  chapters: readonly C[],
): Issue<M, C> | null {
  const mangas = new Map(library.map((manga) => [manga.id, manga]));
  const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const series = record.series.flatMap((item) => {
    const manga = mangas.get(item.manga);
    const own = item.chapters.flatMap((id) => byId.get(id) ?? []);
    return manga && own.length > 0 ? [{ manga, chapters: own }] : [];
  });
  if (series.length === 0) return null;
  return { number: record.number, date: lastSunday(new Date(record.openedAt * 1000)), series, record };
}

/** Series of the issue with something left to read. */
export function seriesLeft<M extends IssueManga, C extends IssueChapter>(issue: Issue<M, C>): IssueSeries<M, C>[] {
  return issue.series.filter((item) => item.chapters.some((chapter) => !chapter.isRead));
}

/** Where to enter a series: what is left of it, or its start when it is all read. */
export function entryOf<C extends IssueChapter>(series: IssueSeries<IssueManga, C>): C {
  return series.chapters.find((chapter) => !chapter.isRead) ?? series.chapters[0]!;
}

export interface IssuePlace<M extends IssueManga, C extends IssueChapter> {
  series: IssueSeries<M, C>;
  previous: C | undefined;
  /** Next chapter of the same series. */
  next: C | undefined;
  /** What comes after this series; undefined in the last one. */
  nextSeries: IssueSeries<M, C> | undefined;
}

/** Where a chapter is in the issue; null when it is not in it. */
export function placeIn<M extends IssueManga, C extends IssueChapter>(
  issue: Issue<M, C>,
  chapterId: number,
): IssuePlace<M, C> | null {
  for (const [index, series] of issue.series.entries()) {
    const at = series.chapters.findIndex((chapter) => chapter.id === chapterId);
    if (at < 0) continue;
    return {
      series,
      previous: series.chapters[at - 1],
      next: series.chapters[at + 1],
      nextSeries: issue.series[index + 1],
    };
  }
  return null;
}
