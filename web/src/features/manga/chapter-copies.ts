import type { ChapterListItemFragment } from '../../graphql/generated/graphql';

// The same chapter published by several scanlation groups.
// Android has the same rule in ui/common/ChapterCopies.kt: change both.

type Chapter = Pick<ChapterListItemFragment, 'id' | 'chapterNumber' | 'sourceOrder' | 'scanlator'>;
type Position = Pick<ChapterListItemFragment, 'chapterNumber' | 'sourceOrder' | 'scanlator'>;

const group = (chapter: Pick<Chapter, 'scanlator'>) => chapter.scanlator?.trim() ?? '';

/**
 * Same number, different group. The same group with the same number is a part of the chapter,
 * and without a group there is no telling: losing content is worse than a repeat.
 */
export function isCopy(a: Position, b: Position): boolean {
  if (a.chapterNumber < 0 || a.chapterNumber !== b.chapterNumber) return false;
  return group(a) !== '' && group(b) !== '' && group(a) !== group(b);
}

const inReadingOrder = <T extends Pick<Chapter, 'sourceOrder'>>(chapters: readonly T[]) =>
  [...chapters].sort((a, b) => a.sourceOrder - b.sourceOrder);

/** First chapter of `ahead` (nearest first) that is not the current one again. */
function step<T extends Chapter>(ahead: readonly T[], current: Position): T | undefined {
  const start = ahead.findIndex((chapter) => !isCopy(chapter, current));
  const first = ahead[start];
  if (!first) return undefined;
  // Among its copies (and its parts), stay with the group being read.
  for (const chapter of ahead.slice(start)) {
    const part = chapter.chapterNumber === first.chapterNumber && group(chapter) === group(first);
    if (chapter !== first && !part && !isCopy(chapter, first)) break;
    if (group(chapter) === group(current)) return chapter;
  }
  return first;
}

export function nextChapter<T extends Chapter>(chapters: readonly T[], current: Position): T | undefined {
  return step(
    inReadingOrder(chapters).filter((chapter) => chapter.sourceOrder > current.sourceOrder),
    current,
  );
}

export function previousChapter<T extends Chapter>(chapters: readonly T[], current: Position): T | undefined {
  return step(
    inReadingOrder(chapters)
      .filter((chapter) => chapter.sourceOrder < current.sourceOrder)
      .reverse(),
    current,
  );
}

/** Copies next to the current chapter: a number that comes back later (a new season) is not one. */
export function copiesOf<T extends Chapter>(chapters: readonly T[], current: Pick<Chapter, 'id'>): T[] {
  const sorted = inReadingOrder(chapters);
  const at = sorted.findIndex((chapter) => chapter.id === current.id);
  const own = sorted[at];
  if (!own) return [];
  let start = at;
  let end = at;
  while (sorted[start - 1]?.chapterNumber === own.chapterNumber) start--;
  while (sorted[end + 1]?.chapterNumber === own.chapterNumber) end++;
  return sorted.slice(start, end + 1).filter((chapter) => isCopy(chapter, own));
}

/** Unread chapters besides the current one, counting each only once. */
export function unreadLeft(
  chapters: readonly (Chapter & Pick<ChapterListItemFragment, 'isRead'>)[],
  currentId: number,
): number {
  const skipped = new Set([currentId, ...copiesOf(chapters, { id: currentId }).map((chapter) => chapter.id)]);
  let left = 0;
  let number: number | undefined;
  let counted: Position | undefined;
  for (const chapter of inReadingOrder(chapters)) {
    if (chapter.chapterNumber !== number) counted = undefined;
    number = chapter.chapterNumber;
    if (chapter.isRead || skipped.has(chapter.id) || (counted && isCopy(chapter, counted))) continue;
    counted = chapter;
    left++;
  }
  return left;
}
