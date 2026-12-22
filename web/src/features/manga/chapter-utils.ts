import type { ChapterListItemFragment, MangaDetailFragment } from '../../graphql/generated/graphql';
import { chapterNumber, chapterReference } from './chapter-label';

type Chapter = ChapterListItemFragment;

/** Cached chapter list older than this is refreshed from the source in the background. */
export const CHAPTERS_STALE_AFTER_S = 24 * 60 * 60;

/**
 * Whether opening the page must scrape the source. Note: Suwayomi's `*FetchedAt`,
 * `lastReadAt` and `inLibraryAt` are Unix **seconds**; only `uploadDate` is milliseconds.
 */
export function fetchNeed(
  manga: Pick<MangaDetailFragment, 'initialized' | 'chaptersLastFetchedAt'>,
  chapterCount: number,
  nowSeconds: number,
): 'required' | 'stale' | 'fresh' {
  if (needsInitialFetch(manga, chapterCount)) return 'required';
  return nowSeconds - Number(manga.chaptersLastFetchedAt) > CHAPTERS_STALE_AFTER_S ? 'stale' : 'fresh';
}

/** Never scraped (or nothing cached): the page has nothing to show until it is. */
export function needsInitialFetch(
  manga: Pick<MangaDetailFragment, 'initialized' | 'chaptersLastFetchedAt'>,
  chapterCount: number,
): boolean {
  return !manga.initialized || Number(manga.chaptersLastFetchedAt ?? 0) === 0 || chapterCount === 0;
}

/** Chapter list as shown: reading order or newest first, optionally without read ones. */
export function visibleChapters(chapters: readonly Chapter[], descending: boolean, hideRead: boolean): Chapter[] {
  return chapters
    .filter((chapter) => !hideRead || !chapter.isRead)
    .sort((a, b) => (descending ? b.sourceOrder - a.sourceOrder : a.sourceOrder - b.sourceOrder));
}

/** Ids of the chapters before `chapter` in reading order that are still unread. */
export function unreadBefore(chapters: readonly Chapter[], chapter: Chapter): number[] {
  return chapters.filter((other) => other.sourceOrder < chapter.sourceOrder && !other.isRead).map((other) => other.id);
}

export interface ReadTarget {
  chapter: Pick<Chapter, 'id' | 'name' | 'lastPageRead'> & { isRead?: boolean };
  label: string;
}

/**
 * Main button: start the first chapter, continue the first unread one, or re-read from
 * the start once everything is read.
 */
export function readTarget(
  manga: Pick<MangaDetailFragment, 'firstUnreadChapter' | 'lastReadChapter'>,
  chapters: readonly Chapter[],
): ReadTarget | null {
  const first = chapters.reduce<Chapter | null>(
    (lowest, chapter) => (lowest === null || chapter.sourceOrder < lowest.sourceOrder ? chapter : lowest),
    null,
  );
  if (!first) return null;
  const unread = manga.firstUnreadChapter;
  if (!unread) return { chapter: first, label: 'Releer desde el principio' };
  const started = manga.lastReadChapter !== null && manga.lastReadChapter !== undefined;
  if (!started && unread.id === first.id && unread.lastPageRead === 0) {
    return { chapter: unread, label: 'Empezar a leer' };
  }
  const listed = chapters.find((chapter) => chapter.id === unread.id);
  return { chapter: unread, label: `Seguir por ${listed ? chapterReference(listed) : unread.name}` };
}

/** «327, leídos hasta el 58». */
export function readingProgress(chapters: readonly Chapter[]): string | null {
  if (chapters.length === 0) return null;
  const read = chapters.filter((chapter) => chapter.isRead);
  if (read.length === 0) return String(chapters.length);
  if (read.length === chapters.length) return `${chapters.length}, todos leídos`;
  const last = read.reduce((furthest, chapter) => (chapter.sourceOrder > furthest.sourceOrder ? chapter : furthest));
  const number = chapterNumber(last);
  return number === null ? `${chapters.length}, ${read.length} leídos` : `${chapters.length}, leídos hasta el ${number}`;
}

const dateFormatter = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

/** `uploadDate` is in milliseconds; 0 means unknown. */
export function formatUploadDate(uploadDate: string): string | null {
  const value = Number(uploadDate);
  return value > 0 ? dateFormatter.format(new Date(value)) : null;
}
