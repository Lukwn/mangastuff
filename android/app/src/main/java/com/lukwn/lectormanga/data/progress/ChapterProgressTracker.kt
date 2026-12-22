package com.lukwn.lectormanga.data.progress

/**
 * Progress of the chapter currently on screen. It belongs to exactly one loaded chapter:
 * nothing can be saved while another one is loading or failed to load, so the state of the
 * previous chapter can never be written to the next one.
 */
class ChapterProgressTracker {
    data class Snapshot(val chapterId: Int, val page: Int, val isRead: Boolean)

    private var current: Snapshot? = null
    private var saved: Snapshot? = null

    /** Starts tracking a chapter that has finished loading; opening it is not a change. */
    fun begin(chapterId: Int, page: Int, isRead: Boolean) {
        current = Snapshot(chapterId, page, isRead)
        saved = current
    }

    fun clear() {
        current = null
        saved = null
    }

    fun onPage(page: Int, pageCount: Int) {
        val state = current ?: return
        current = state.copy(page = page, isRead = state.isRead || page >= pageCount - 1)
    }

    /** Returns the state to save, or null if there is nothing new since the last call. */
    fun takeUnsaved(): Snapshot? {
        val state = current ?: return null
        if (state == saved) return null
        saved = state
        return state
    }
}
