package com.lukwn.lectormanga.data.progress

import com.lukwn.lectormanga.data.db.AppDatabase
import com.lukwn.lectormanga.data.db.PendingProgressEntity
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.network.GraphQlException
import com.lukwn.lectormanga.data.network.SuwayomiApi
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Single entry point for reading progress. Every change is written to Room first
 * (`pending_progress`) and only removed once Suwayomi confirms it, so closing a screen,
 * losing the connection or killing the app never loses it.
 */
class ProgressRepository(
    private val db: AppDatabase,
    private val api: SuwayomiApi,
    private val scope: CoroutineScope,
    private val scheduleSync: () -> Unit,
) {
    private val pendingDao get() = db.pendingProgressDao()
    private val libraryDao get() = db.localLibraryDao()
    private val pushMutex = Mutex()

    /** Just-saved changes: a chapter list requested before the save may still arrive after it. */
    private val recent = ConcurrentHashMap<Int, PendingProgressEntity>()

    /** Saves outside the caller's lifecycle: the reader calls this while it is being closed. */
    fun save(chapterId: Int, mangaId: Int, page: Int, isRead: Boolean) {
        val now = System.currentTimeMillis()
        scope.launch {
            val entry = PendingProgressEntity(
                chapterId = chapterId,
                mangaId = mangaId,
                lastPageRead = page,
                isRead = isRead || pendingDao.get(chapterId)?.isRead == true,
                updatedAt = now,
            )
            recent[chapterId] = entry
            pendingDao.upsert(entry)
            libraryDao.updateChapterProgress(chapterId, page, entry.isRead)
            push(entry)
        }
    }

    /**
     * Marks chapters as read / unread, on this device and on the server. With [keepPage] no page
     * is ever sent for them, not even later: it would put them in the history.
     */
    suspend fun setRead(mangaId: Int, chapters: List<Chapter>, isRead: Boolean, keepPage: Boolean = false) {
        if (chapters.isEmpty()) return
        val now = System.currentTimeMillis()
        val entries = chapters.map {
            PendingProgressEntity(
                chapterId = it.id,
                mangaId = mangaId,
                lastPageRead = when {
                    !isRead -> ProgressMerge.MARK_UNREAD_PAGE
                    // A page read here and not sent yet still has to arrive.
                    keepPage -> pendingDao.get(it.id)?.lastPageRead?.takeIf { page -> page >= 0 }
                        ?: ProgressMerge.MARK_READ_PAGE
                    else -> it.lastPageRead.coerceAtLeast(0)
                },
                isRead = isRead,
                updatedAt = now,
            )
        }
        entries.forEach { recent[it.chapterId] = it }
        pendingDao.upsertAll(entries)
        chapters.forEach { libraryDao.setChapterRead(it.id, isRead) }
        try {
            pushMutex.withLock {
                val ids = entries.filter { isStillPending(it) }.map { it.chapterId }
                if (ids.isNotEmpty()) {
                    api.updateChapters(ids = ids, isRead = isRead, lastPageRead = if (isRead) null else 0)
                }
            }
            entries.forEach { pendingDao.deleteIfOlderOrEqual(it.chapterId, it.updatedAt) }
            if (isRead) track(listOf(mangaId))
        } catch (ce: CancellationException) {
            scheduleSync()
            throw ce
        } catch (_: Throwable) {
            scheduleSync()
        }
    }

    /** Suwayomi's cached chapter list with local changes applied; also refreshes Room. */
    suspend fun chapters(mangaId: Int): List<Chapter> = reconcile(mangaId, api.mangaChapters(mangaId))

    /**
     * Applies unsynced local changes to a server chapter list and copies the result to the
     * downloaded chapters, so a chapter read on the web opens at that page here too.
     */
    suspend fun reconcile(mangaId: Int, serverChapters: List<Chapter>): List<Chapter> {
        val pending = pendingDao.getForManga(mangaId).associateBy { it.chapterId }
        val merged = serverChapters.map { ch ->
            val state = merge(ch.id, ReadState(ch.lastPageRead, ch.isRead), ch.lastReadAt, pending[ch.id])
            if (state.page == ch.lastPageRead && state.isRead == ch.isRead) {
                ch
            } else {
                ch.copy(lastPageRead = state.page, isRead = state.isRead)
            }
        }
        val byId = merged.associateBy { it.id }
        for (local in libraryDao.getChaptersForManga(mangaId)) {
            val ch = byId[local.id] ?: continue
            if (local.lastPageRead != ch.lastPageRead || local.isRead != ch.isRead || local.isBookmarked != ch.isBookmarked) {
                libraryDao.setServerState(local.id, ch.lastPageRead, ch.isRead, ch.isBookmarked)
            }
        }
        return merged
    }

    suspend fun mergeOne(chapterId: Int, server: ReadState, lastReadAt: String?): ReadState =
        merge(chapterId, server, lastReadAt, pendingDao.get(chapterId))

    private fun merge(
        chapterId: Int,
        server: ReadState,
        lastReadAt: String?,
        pending: PendingProgressEntity?,
    ): ReadState {
        val serverMs = ProgressMerge.serverTimeMs(lastReadAt)
        val local = pending ?: recent[chapterId]?.takeIf {
            // Already confirmed by the server: only useful against a response older than it.
            System.currentTimeMillis() - it.updatedAt < RECENT_MS && it.updatedAt > serverMs + 999L
        }
        return ProgressMerge.merge(server, serverMs, local)
    }

    /**
     * Drops what belongs to the signed-in account, so that it is never sent to another one.
     * Waits for a request on its way; the ones behind it find nothing left to send.
     */
    suspend fun forgetAccount() = pushMutex.withLock {
        pendingDao.clearAll()
        recent.clear()
        libraryDao.resetReadingState()
    }

    private suspend fun isStillPending(entry: PendingProgressEntity): Boolean =
        pendingDao.get(entry.chapterId)?.updatedAt == entry.updatedAt

    /** Schedules the worker if a previous session left changes behind. */
    suspend fun resumeSync() {
        if (pendingDao.getAll().isNotEmpty()) scheduleSync()
    }

    /** Sends everything pending. Returns true if something failed and must be retried. */
    suspend fun syncPending(): Boolean {
        val pending = pendingDao.getAll()
        if (pending.isEmpty()) return false
        val server = try {
            api.chaptersByIds(pending.map { it.chapterId }).associateBy { it.id }
        } catch (ce: CancellationException) {
            throw ce
        } catch (_: Throwable) {
            return true
        }

        var needsRetry = false
        val finished = LinkedHashSet<Int>()
        for (item in pending) {
            var sent = false
            val remote = server[item.chapterId]
            // A chapter the server no longer has would fail forever: drop it.
            val toSend = remote?.let {
                ProgressMerge.pushFor(
                    server = ReadState(it.lastPageRead, it.isRead),
                    serverReadAtMs = ProgressMerge.serverTimeMs(it.lastReadAt),
                    pending = item,
                )
            }
            try {
                if (toSend != null) {
                    pushMutex.withLock {
                        // Superseded, or forgotten with its account, since the list was read.
                        if (isStillPending(item)) {
                            api.updateChapterProgress(item.chapterId, toSend.lastPageRead, toSend.isRead)
                            sent = true
                        }
                    }
                }
                if (sent && toSend?.isRead == true) finished += item.mangaId
                pendingDao.deleteIfOlderOrEqual(item.chapterId, item.updatedAt)
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: GraphQlException) {
                if (e.isUnauthorized) return true
                needsRetry = true
            } catch (_: Throwable) {
                needsRetry = true
            }
        }
        track(finished)
        return needsRetry
    }

    /**
     * Tells the linked trackers (AniList, MyAnimeList…), which Suwayomi does not do by
     * itself. In the background and without retries: the next chapter sends the last one read.
     */
    private fun track(mangaIds: Collection<Int>) {
        if (mangaIds.isEmpty()) return
        scope.launch {
            for (mangaId in mangaIds) {
                try {
                    api.trackProgress(mangaId)
                } catch (ce: CancellationException) {
                    throw ce
                } catch (_: Throwable) {
                    // Nothing to undo: the progress itself is already saved.
                }
            }
        }
    }

    private suspend fun push(entry: PendingProgressEntity) {
        try {
            val push = pushMutex.withLock {
                // Superseded while waiting: the newer change sends its own state.
                if (!isStillPending(entry)) return
                ProgressMerge.pushFor(entry).also {
                    api.updateChapterProgress(entry.chapterId, it.lastPageRead, it.isRead)
                }
            }
            pendingDao.deleteIfOlderOrEqual(entry.chapterId, entry.updatedAt)
            if (push.isRead == true) track(listOf(entry.mangaId))
        } catch (ce: CancellationException) {
            throw ce
        } catch (_: Throwable) {
            scheduleSync()
        }
    }

    private companion object {
        const val RECENT_MS = 60_000L
    }
}
