import { chapterNumber } from '../manga/chapter-label';
import type { IssueChapterItem } from './issue-queries';

/** Null unless the pages of every chapter are known. */
export function pagesOf(chapters: readonly IssueChapterItem[]): number | null {
  return chapters.every((chapter) => chapter.pageCount > 0)
    ? chapters.reduce((total, chapter) => total + chapter.pageCount, 0)
    : null;
}

export const numberOf = (chapter: IssueChapterItem) => chapterNumber(chapter) ?? '—';

/** «214», or «214–215» with several chapters. */
export function numberRange(chapters: readonly IssueChapterItem[]): string {
  const first = numberOf(chapters[0]!);
  const last = numberOf(chapters.at(-1)!);
  return first === last ? first : `${first}–${last}`;
}

export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
