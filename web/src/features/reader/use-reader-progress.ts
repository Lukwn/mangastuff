import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { UpdateChaptersDocument } from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';
import { saveProgress } from './pending-progress';

const SAVE_DEBOUNCE_MS = 1500;

interface ReaderProgressOptions {
  mangaId: number;
  chapterId: number;
  pageCount: number;
  currentPage: number;
  initialLastPageRead: number;
  initiallyRead: boolean;
  /** Opened to look at a page: nothing up to where the chapter had been read is saved. */
  visiting?: boolean;
  /** Unread copies by other groups, marked as read with it; undefined while unknown. */
  unreadCopies?: readonly number[] | undefined;
}

/**
 * Syncs `lastPageRead` (0-based) to Suwayomi: debounced while reading, flushed on
 * exit / tab hide (keepalive), and `isRead: true` as soon as the last page is reached.
 * Each save is kept on the device until the server confirms it (`pending-progress.ts`).
 * While visiting, only pages beyond what had already been read count.
 * Android has the same rule in `ChapterProgressTracker.kt`: change both.
 */
export function useReaderProgress({
  mangaId,
  chapterId,
  pageCount,
  currentPage,
  initialLastPageRead,
  initiallyRead,
  visiting = false,
  unreadCopies,
}: ReaderProgressOptions) {
  const queryClient = useQueryClient();
  const savedPage = useRef(initialLastPageRead);
  // A chapter marked as read by hand may say it was never opened: there, the visited page (and
  // its partner on a spread) does not count either.
  const untouchedUpTo = useRef(
    !visiting ? -1 : initiallyRead ? Math.max(initialLastPageRead, currentPage + 1) : initialLastPageRead,
  );
  const pendingPage = useRef<number | null>(null);
  const readSaved = useRef(initiallyRead);
  const timer = useRef<number | undefined>(undefined);
  const lastSave = useRef<Promise<unknown>>(Promise.resolve());
  const finishedHere = useRef(false);
  const copiesSave = useRef<Promise<unknown> | null>(null);

  const save = useCallback(
    (page: number, markRead: boolean, keepalive: boolean) => {
      savedPage.current = page;
      pendingPage.current = null;
      lastSave.current = saveProgress(queryClient, { chapterId, mangaId, lastPageRead: page, isRead: markRead }, keepalive);
    },
    [queryClient, chapterId, mangaId],
  );

  const flush = useCallback(
    (keepalive: boolean) => {
      window.clearTimeout(timer.current);
      const page = pendingPage.current;
      if (page !== null && page !== savedPage.current) save(page, false, keepalive);
    },
    [save],
  );

  useEffect(() => {
    if (pageCount === 0) return;
    if (currentPage <= untouchedUpTo.current) {
      pendingPage.current = null;
      window.clearTimeout(timer.current);
      return;
    }
    if (currentPage >= pageCount - 1 && !readSaved.current) {
      readSaved.current = true;
      finishedHere.current = true;
      window.clearTimeout(timer.current);
      save(currentPage, true, false);
      return;
    }
    if (currentPage === savedPage.current) {
      pendingPage.current = null;
      window.clearTimeout(timer.current);
      return;
    }
    pendingPage.current = currentPage;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => flush(false), SAVE_DEBOUNCE_MS);
  }, [currentPage, pageCount, save, flush]);

  // After the effect above, which tells that the chapter has just been finished. Only `isRead`:
  // with a page, Suwayomi would put the copies in the history.
  const copiesKey = unreadCopies?.join(',');
  useEffect(() => {
    if (!finishedHere.current || copiesKey === undefined || copiesSave.current) return;
    const ids = copiesKey ? copiesKey.split(',').map(Number) : [];
    if (ids.length === 0) return;
    copiesSave.current = execute(UpdateChaptersDocument, { ids, patch: { isRead: true } }).catch((error: unknown) =>
      console.warn('Failed to mark the copies as read', error),
    );
  }, [copiesKey, currentPage, pageCount]);

  useEffect(() => {
    const onPageHide = () => flush(true);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush(true);
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flush(true);
      // Refresh chapter lists/metadata once the last write has landed.
      void Promise.all([lastSave.current, copiesSave.current]).finally(() => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.mangaChapters(mangaId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.chapter(chapterId) });
        // Unread counts and "continue" targets in the library.
        void queryClient.invalidateQueries({ queryKey: queryKeys.libraryMangas });
        void queryClient.invalidateQueries({ queryKey: queryKeys.readingHistory });
      });
    };
  }, [flush, queryClient, mangaId, chapterId]);
}
