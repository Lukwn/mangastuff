import type { QueryClient } from '@tanstack/react-query';
import {
  PendingProgressChaptersDocument,
  UpdateChapterProgressDocument,
  UpdateChaptersDocument,
} from '../../graphql/generated/graphql';
import { useAuthStore } from '../../lib/auth';
import { GraphQLRequestError, execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';
import { sendTrackProgress } from '../tracking/tracking-queries';

// Reading progress is kept on the device until Suwayomi confirms it, so a failed request loses
// nothing. Same rules as Android's `ProgressMerge.kt` and `ProgressRepository.kt`: change both.

/** Also removed by name in `lib/auth.ts` when another account signs in. */
const STORAGE_KEY = 'lector.pending-progress';
const VERSION = 1;
const MAX_ENTRIES = 200;
/**
 * `lastPageRead` of an entry that marks as read and leaves the page alone (with a page, Suwayomi
 * would put the copy in the history). Same value as on Android.
 */
const MARK_READ_PAGE = -2;

export interface PendingProgress {
  mangaId: number;
  lastPageRead: number;
  isRead: boolean;
  /** Milliseconds; strictly increasing, it tells one save of a chapter from the next. */
  updatedAt: number;
}

interface ServerState {
  lastPageRead: number;
  isRead: boolean;
  /** Seconds. */
  lastReadAt: string;
}

function isEntry(value: unknown): value is PendingProgress {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.mangaId === 'number' &&
    typeof entry.lastPageRead === 'number' &&
    typeof entry.isRead === 'boolean' &&
    typeof entry.updatedAt === 'number'
  );
}

/** Empty when the storage is missing, broken or unavailable. */
function readAll(): Map<number, PendingProgress> {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as {
      version?: unknown;
      chapters?: unknown;
    } | null;
    if (stored?.version !== VERSION || typeof stored.chapters !== 'object' || stored.chapters === null) {
      return new Map();
    }
    return new Map(
      Object.entries(stored.chapters)
        .filter((pair): pair is [string, PendingProgress] => isEntry(pair[1]))
        .map(([id, entry]) => [Number(id), entry]),
    );
  } catch {
    return new Map();
  }
}

function writeAll(entries: ReadonlyMap<number, PendingProgress>): void {
  try {
    const newest = [...entries].sort((a, b) => b[1].updatedAt - a[1].updatedAt).slice(0, MAX_ENTRIES);
    if (newest.length === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: VERSION, chapters: Object.fromEntries(newest) }));
  } catch {
    // No room or no storage: the progress is still sent, only not kept.
  }
}

export function pendingEntry(chapterId: number): PendingProgress | undefined {
  return readAll().get(chapterId);
}

/** Drops an entry unless a later save has replaced it. */
function removeIfSame(chapterId: number, updatedAt: number): void {
  const entries = readAll();
  if (entries.get(chapterId)?.updatedAt !== updatedAt) return;
  entries.delete(chapterId);
  writeAll(entries);
}

/** Marked as unread by hand: an older unsent save must not bring it back. */
export function forgetPending(chapterIds: readonly number[]): void {
  const entries = readAll();
  const found = chapterIds.filter((id) => entries.delete(id));
  if (found.length > 0) writeAll(entries);
}

const serverTimeMs = (lastReadAt: string) => (Number(lastReadAt) || 0) * 1000;

/** The server's chapter with a change it does not know about yet applied on top. */
export function applyPending<T extends ServerState>(chapter: T, pending: PendingProgress | undefined): T {
  if (!pending) return chapter;
  const isRead = chapter.isRead || pending.isRead;
  if (pending.lastPageRead === MARK_READ_PAGE || serverTimeMs(chapter.lastReadAt) > pending.updatedAt) {
    return { ...chapter, isRead };
  }
  return { ...chapter, isRead, lastPageRead: pending.lastPageRead };
}

/** What to send for a pending entry, or null if there is nothing the server lacks. */
export function pushFor(
  server: ServerState,
  pending: PendingProgress,
): { lastPageRead?: number; isRead?: boolean } | null {
  const finishes = pending.isRead && !server.isRead;
  if (pending.lastPageRead === MARK_READ_PAGE || serverTimeMs(server.lastReadAt) > pending.updatedAt) {
    return finishes ? { isRead: true } : null;
  }
  if (server.lastPageRead === pending.lastPageRead && !finishes) return null;
  // Never un-read a chapter just by scrolling back.
  return { lastPageRead: pending.lastPageRead, ...(pending.isRead ? { isRead: true } : {}) };
}

/** Chapters whose save is on its way: the sync leaves them alone. */
const saving = new Map<number, number>();
let lastStamp = 0;

const nextStamp = (previous: PendingProgress | undefined) =>
  (lastStamp = Math.max(Date.now(), lastStamp + 1, (previous?.updatedAt ?? 0) + 1));

/** Holds chapters in `saving` until the returned function is called. */
function hold(chapterIds: readonly number[]): () => void {
  for (const id of chapterIds) saving.set(id, (saving.get(id) ?? 0) + 1);
  return () => {
    for (const id of chapterIds) {
      const left = (saving.get(id) ?? 1) - 1;
      if (left > 0) saving.set(id, left);
      else saving.delete(id);
    }
  };
}

/**
 * Sends the progress of a chapter, keeping it until confirmed. The request leaves before this
 * returns (as `keepalive` needs) and the promise never rejects.
 */
export function saveProgress(
  queryClient: QueryClient,
  { chapterId, mangaId, lastPageRead, isRead }: Omit<PendingProgress, 'updatedAt'> & { chapterId: number },
  keepalive: boolean,
): Promise<void> {
  const entries = readAll();
  const previous = entries.get(chapterId);
  const entry = { mangaId, lastPageRead, isRead: isRead || previous?.isRead === true, updatedAt: nextStamp(previous) };
  writeAll(entries.set(chapterId, entry));
  const settle = hold([chapterId]);

  return execute(
    UpdateChapterProgressDocument,
    { id: chapterId, lastPageRead, ...(entry.isRead ? { isRead: true } : {}) },
    { keepalive },
  ).then(
    () => {
      settle();
      removeIfSame(chapterId, entry.updatedAt);
      if (entry.isRead) void sendTrackProgress(mangaId);
      // The network is back: send what was left behind.
      if ([...readAll().keys()].some((id) => id !== chapterId)) void syncPendingProgress(queryClient);
    },
    (error: unknown) => {
      settle();
      console.warn('Failed to save reading progress', error);
    },
  );
}

/**
 * Marks the copies of a finished chapter as read, keeping that until confirmed. Never rejects.
 */
export function saveCopiesRead(mangaId: number, chapterIds: readonly number[]): Promise<void> {
  const entries = readAll();
  const written = chapterIds.map((chapterId) => {
    const previous = entries.get(chapterId);
    const lastPageRead = previous?.lastPageRead ?? MARK_READ_PAGE;
    const entry = { mangaId, lastPageRead, isRead: true, updatedAt: nextStamp(previous) };
    entries.set(chapterId, entry);
    return { chapterId, entry };
  });
  writeAll(entries);
  const settle = hold(chapterIds);

  return execute(UpdateChaptersDocument, { ids: [...chapterIds], patch: { isRead: true } }).then(
    () => {
      settle();
      // A page of its own is still unsent: the sync takes care of it.
      for (const { chapterId, entry } of written) {
        if (entry.lastPageRead === MARK_READ_PAGE) removeIfSame(chapterId, entry.updatedAt);
      }
    },
    (error: unknown) => {
      settle();
      console.warn('Failed to mark the copies as read', error);
    },
  );
}

async function sync(queryClient: QueryClient): Promise<void> {
  const { userId } = useAuthStore.getState();
  // The entries are one account's: nothing is sent once another is signing in.
  const allowed = () => {
    const state = useAuthStore.getState();
    return !state.authRequired && state.userId === userId;
  };
  const entries = [...readAll()].filter(([chapterId]) => !saving.has(chapterId));
  if (entries.length === 0 || !allowed()) return;

  const { chapters } = await execute(PendingProgressChaptersDocument, { ids: entries.map(([id]) => id) });
  const server = new Map(chapters.nodes.map((chapter) => [chapter.id, chapter]));
  const sent: { chapterId: number; mangaId: number }[] = [];
  const finished = new Set<number>();

  for (const [chapterId, entry] of entries) {
    const remote = server.get(chapterId);
    // A chapter the server no longer has would stay forever.
    const push = remote ? pushFor(remote, entry) : null;
    if (push) {
      if (!allowed()) break;
      // Superseded, or being saved by the reader right now.
      if (saving.has(chapterId) || pendingEntry(chapterId)?.updatedAt !== entry.updatedAt) continue;
      try {
        await execute(UpdateChapterProgressDocument, { id: chapterId, ...push });
      } catch (error) {
        console.warn('Failed to send pending progress', error);
        if (error instanceof GraphQLRequestError) continue;
        break;
      }
      sent.push({ chapterId, mangaId: entry.mangaId });
      if (push.isRead) finished.add(entry.mangaId);
    }
    removeIfSame(chapterId, entry.updatedAt);
  }

  for (const mangaId of finished) void sendTrackProgress(mangaId);
  if (sent.length === 0) return;
  for (const { chapterId, mangaId } of sent) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.mangaChapters(mangaId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.chapter(chapterId) });
  }
  void queryClient.invalidateQueries({ queryKey: queryKeys.libraryMangas });
  void queryClient.invalidateQueries({ queryKey: queryKeys.readingHistory });
}

let running: Promise<void> | null = null;

/** Sends what could not be sent, one run at a time. Without entries it asks nothing. */
export function syncPendingProgress(queryClient: QueryClient): Promise<void> {
  running ??= sync(queryClient)
    .catch((error: unknown) => console.warn('Failed to sync reading progress', error))
    .finally(() => {
      running = null;
    });
  return running;
}
