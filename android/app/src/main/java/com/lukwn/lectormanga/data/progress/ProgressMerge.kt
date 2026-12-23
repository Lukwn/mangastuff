package com.lukwn.lectormanga.data.progress

import com.lukwn.lectormanga.data.db.PendingProgressEntity

data class ReadState(val page: Int, val isRead: Boolean)

/** What [ProgressMerge.pushFor] decided to send; null fields are left untouched on the server. */
data class ProgressPush(val lastPageRead: Int?, val isRead: Boolean?)

/**
 * Rules for reconciling reading progress between this device and Suwayomi, which other
 * clients (the web app) also write to. The most recent write wins, except that a chapter
 * finished offline is never un-read by an older or newer page position.
 */
object ProgressMerge {
    /**
     * `lastPageRead` of a pending entry that means "explicitly marked as unread", as opposed
     * to `isRead = false`, which only means "not finished in this reading session".
     */
    const val MARK_UNREAD_PAGE = -1

    /** `lastPageRead` of a pending entry that marks as read and leaves the page alone. */
    const val MARK_READ_PAGE = -2

    fun isMarkUnread(entry: PendingProgressEntity): Boolean = entry.lastPageRead == MARK_UNREAD_PAGE

    /** Suwayomi's `lastReadAt` is in Unix seconds; 0 when never read. */
    fun serverTimeMs(lastReadAtSeconds: String?): Long = (lastReadAtSeconds?.toLongOrNull() ?: 0L) * 1000L

    /** State to show: the server's, with a change it does not know about yet applied on top. */
    fun merge(server: ReadState, serverReadAtMs: Long, pending: PendingProgressEntity?): ReadState = when {
        pending == null -> server
        serverReadAtMs > pending.updatedAt -> server.copy(isRead = server.isRead || pending.isRead)
        isMarkUnread(pending) -> ReadState(page = 0, isRead = false)
        pending.lastPageRead == MARK_READ_PAGE -> server.copy(isRead = true)
        else -> ReadState(page = pending.lastPageRead, isRead = server.isRead || pending.isRead)
    }

    /** What to send for a pending entry, or null if the server already has something newer. */
    fun pushFor(server: ReadState, serverReadAtMs: Long, pending: PendingProgressEntity): ProgressPush? = when {
        serverReadAtMs > pending.updatedAt ->
            if (pending.isRead && !server.isRead) ProgressPush(lastPageRead = null, isRead = true) else null
        else -> pushFor(pending)
    }

    fun pushFor(pending: PendingProgressEntity): ProgressPush = when {
        isMarkUnread(pending) -> ProgressPush(lastPageRead = 0, isRead = false)
        pending.lastPageRead == MARK_READ_PAGE -> ProgressPush(lastPageRead = null, isRead = true)
        else -> ProgressPush(
            lastPageRead = pending.lastPageRead,
            // Never un-read a chapter just by scrolling back.
            isRead = if (pending.isRead) true else null,
        )
    }
}
