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

    private var untouchedUpTo = -1

    /**
     * Starts tracking a chapter that has finished loading; opening it is not a change. When it is
     * opened to look at a page, [page] is where it had been left and pages up to [untouchedUpTo]
     * do not count (see [visitLimit]).
     */
    fun begin(chapterId: Int, page: Int, isRead: Boolean, untouchedUpTo: Int = -1) {
        this.untouchedUpTo = untouchedUpTo
        current = Snapshot(chapterId, page, isRead)
        saved = current
    }

    fun clear() {
        current = null
        saved = null
    }

    /** True only when this page is what turned the chapter into a read one. */
    fun onPage(page: Int, pageCount: Int): Boolean {
        val state = current ?: return false
        if (page <= untouchedUpTo) return false
        val isRead = state.isRead || page >= pageCount - 1
        current = state.copy(page = page, isRead = isRead)
        return isRead && !state.isRead
    }

    /** Returns the state to save, or null if there is nothing new since the last call. */
    fun takeUnsaved(): Snapshot? {
        val state = current ?: return null
        if (state == saved) return null
        saved = state
        return state
    }

    companion object {
        /**
         * Last page a visit leaves alone; the web does the same in `use-reader-progress.ts`: change
         * both. A chapter marked as read by hand may say it was never opened: there, the visited
         * page (and its partner on a spread) does not count either.
         */
        fun visitLimit(lastPageRead: Int, isRead: Boolean, visitedPage: Int): Int =
            if (isRead) maxOf(lastPageRead, visitedPage + 1) else lastPageRead
    }
}
