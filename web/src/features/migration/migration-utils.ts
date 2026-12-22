import type { ChapterListItemFragment } from '../../graphql/generated/graphql';

type Chapter = Pick<
  ChapterListItemFragment,
  'id' | 'chapterNumber' | 'isRead' | 'isBookmarked' | 'lastPageRead' | 'lastReadAt' | 'pageCount'
>;

export interface MigrationPlan {
  /** New chapters to mark as read. */
  read: number[];
  bookmarked: number[];
  /** Chapters left half read. */
  partial: { id: number; lastPageRead: number }[];
  /** The one read last, written at the end so that «Seguir leyendo» knows about it. */
  latest: { id: number; lastPageRead: number; isRead: boolean } | null;
  /** Numbers of the chapters read before that the new source does not have. */
  missing: number[];
}

/** Sources that cannot tell the number of a chapter give -1. */
const hasNumber = (chapter: Chapter) => chapter.chapterNumber >= 0;

/** Several groups can translate the same chapter: what was done with any of them counts. */
function byNumber(chapters: readonly Chapter[]): Map<number, Chapter[]> {
  const map = new Map<number, Chapter[]>();
  for (const chapter of chapters) {
    if (!hasNumber(chapter)) continue;
    const same = map.get(chapter.chapterNumber);
    if (same) same.push(chapter);
    else map.set(chapter.chapterNumber, [chapter]);
  }
  return map;
}

/**
 * What to write in the new source so that reading goes on where it was. Chapters are
 * matched by number. The ones the old source did not have (sources split them in
 * different ways: 10, 10.5…) count as read when a later one was read.
 */
export function planMigration(from: readonly Chapter[], to: readonly Chapter[]): MigrationPlan {
  const old = byNumber(from);
  const next = byNumber(to);
  const readNumbers = [...old].filter(([, chapters]) => chapters.some((chapter) => chapter.isRead)).map(([n]) => n);
  const highestRead = Math.max(-1, ...readNumbers);

  const plan: MigrationPlan = { read: [], bookmarked: [], partial: [], latest: null, missing: [] };
  for (const [number, chapters] of next) {
    const before = old.get(number);
    const read = before ? before.some((chapter) => chapter.isRead) : number < highestRead;
    const bookmarked = before?.some((chapter) => chapter.isBookmarked) ?? false;
    const page = Math.max(0, ...(before ?? []).map((chapter) => chapter.lastPageRead));
    for (const chapter of chapters) {
      if (read && !chapter.isRead) plan.read.push(chapter.id);
      if (bookmarked && !chapter.isBookmarked) plan.bookmarked.push(chapter.id);
      if (!read && !chapter.isRead && page > chapter.lastPageRead) {
        plan.partial.push({ id: chapter.id, lastPageRead: clampPage(page, chapter) });
      }
    }
  }
  plan.missing = readNumbers.filter((number) => !next.has(number)).sort((a, b) => a - b);

  // The chapter read last that also exists in the new source.
  const history = from
    .filter((chapter) => Number(chapter.lastReadAt) > 0 && next.has(chapter.chapterNumber))
    .sort((a, b) => Number(b.lastReadAt) - Number(a.lastReadAt));
  const last = history[0];
  const target = last && next.get(last.chapterNumber)?.[0];
  if (last && target) {
    plan.latest = {
      id: target.id,
      lastPageRead: clampPage(Math.max(last.lastPageRead, target.lastPageRead), target),
      isRead: last.isRead || target.isRead,
    };
    // Written once, not twice.
    plan.partial = plan.partial.filter((chapter) => chapter.id !== target.id);
  }
  return plan;
}

/** The new source may cut the pages in another way (0 pages = not known yet). */
function clampPage(page: number, chapter: Chapter): number {
  return chapter.pageCount > 0 ? Math.min(page, chapter.pageCount - 1) : page;
}

/** "3, 7-12, 20" */
export function formatChapterNumbers(numbers: readonly number[]): string {
  const ranges: [number, number][] = [];
  for (const number of numbers) {
    const last = ranges.at(-1);
    if (last && number === last[1] + 1) last[1] = number;
    else ranges.push([number, number]);
  }
  return ranges.map(([from, to]) => (from === to ? String(from) : `${from}-${to}`)).join(', ');
}
