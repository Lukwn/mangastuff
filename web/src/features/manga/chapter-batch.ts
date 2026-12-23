/**
 * «Juntar capítulos»: a series waits until it has N unread chapters before showing up again.
 * Android has the same rules in `data/library/ChapterBatch.kt`: change both together.
 */
export const BATCH_META = 'lector.batch';
export const BATCH_SIZES = [3, 5, 10, 20] as const;

interface Batched {
  status: string;
  unreadCount: number;
  meta: readonly { key: string; value: string }[];
  /** `fetchedAt` in seconds. */
  firstUnreadChapter?: { fetchedAt: string } | null;
  /** `lastReadAt` in seconds. */
  lastReadChapter?: { lastReadAt: string } | null;
}

/** A series that has ended will not gather anything else. */
export function hasEnded(status: string): boolean {
  return status === 'COMPLETED' || status === 'PUBLISHING_FINISHED' || status === 'CANCELLED';
}

/** Chapters to gather; 0 = off. */
export function batchSize(meta: Batched['meta']): number {
  const value = meta.find((item) => item.key === BATCH_META)?.value ?? '';
  const size = /^\d{1,2}$/.test(value) ? Number(value) : 0;
  return size >= 2 ? size : 0;
}

/**
 * Still waiting. Only what arrived after the last read is gathered: whoever is halfway through a
 * batch goes on seeing it as always. The last chapters of a series that ends do not wait.
 */
export function isGathering(manga: Batched): boolean {
  const first = manga.firstUnreadChapter;
  return (
    !hasEnded(manga.status) &&
    manga.unreadCount > 0 &&
    manga.unreadCount < batchSize(manga.meta) &&
    first != null &&
    Number(first.fetchedAt) > Number(manga.lastReadChapter?.lastReadAt ?? 0)
  );
}

export function isGathered(manga: Batched): boolean {
  const size = batchSize(manga.meta);
  return size > 0 && manga.unreadCount >= size;
}
