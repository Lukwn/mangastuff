package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.db.PendingProgressEntity
import com.lukwn.lectormanga.data.progress.ChapterProgressTracker
import com.lukwn.lectormanga.data.progress.ProgressMerge
import com.lukwn.lectormanga.data.progress.ProgressPush
import com.lukwn.lectormanga.data.progress.ReadState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ChapterProgressTrackerTest {
    private val tracker = ChapterProgressTracker()

    @Test
    fun openingAChapterIsNotAChange() {
        tracker.begin(chapterId = 1, page = 4, isRead = false)
        tracker.onPage(4, pageCount = 20)
        assertNull(tracker.takeUnsaved())
    }

    @Test
    fun reachingTheLastPageMarksTheChapterAsRead() {
        tracker.begin(chapterId = 1, page = 0, isRead = false)
        tracker.onPage(19, pageCount = 20)
        assertEquals(ChapterProgressTracker.Snapshot(1, 19, true), tracker.takeUnsaved())
        // Going back never un-reads it.
        tracker.onPage(3, pageCount = 20)
        assertEquals(ChapterProgressTracker.Snapshot(1, 3, true), tracker.takeUnsaved())
    }

    @Test
    fun theSameStateIsSavedOnce() {
        tracker.begin(chapterId = 1, page = 0, isRead = false)
        tracker.onPage(2, pageCount = 20)
        tracker.takeUnsaved()
        assertNull(tracker.takeUnsaved())
    }

    @Test
    fun onlyThePageThatFinishesAChapterSaysSo() {
        assertFalse(tracker.onPage(19, pageCount = 20))
        tracker.begin(chapterId = 1, page = 0, isRead = false)
        assertFalse(tracker.onPage(5, pageCount = 20))
        assertTrue(tracker.onPage(19, pageCount = 20))
        assertFalse(tracker.onPage(19, pageCount = 20))
        tracker.begin(chapterId = 2, page = 0, isRead = true)
        assertFalse(tracker.onPage(19, pageCount = 20))
    }

    /** A visit opens a page to look at it: the cases of `visiting` in `use-reader-progress.test.tsx`. */
    private fun visit(lastPageRead: Int, isRead: Boolean, page: Int) = tracker.begin(
        chapterId = 1,
        page = lastPageRead,
        isRead = isRead,
        untouchedUpTo = ChapterProgressTracker.visitLimit(lastPageRead, isRead, page),
    )

    @Test
    fun visitingWhatHadBeenReadChangesNothing() {
        visit(lastPageRead = 8, isRead = false, page = 2)
        for (page in listOf(2, 3, 8)) assertFalse(tracker.onPage(page, pageCount = 20))
        assertNull(tracker.takeUnsaved())
    }

    @Test
    fun aChapterMarkedAsReadByHandIsUntouchedUntilTheVisitMovesOn() {
        visit(lastPageRead = 0, isRead = true, page = 4)
        tracker.onPage(4, pageCount = 20)
        tracker.onPage(5, pageCount = 20) // the other half of the spread
        assertNull(tracker.takeUnsaved())
        tracker.onPage(6, pageCount = 20)
        assertEquals(ChapterProgressTracker.Snapshot(1, 6, true), tracker.takeUnsaved())
    }

    @Test
    fun aVisitThatReadsBeyondSavesAgainButNotOnTheWayBack() {
        visit(lastPageRead = 8, isRead = false, page = 2)
        tracker.onPage(10, pageCount = 20)
        assertEquals(ChapterProgressTracker.Snapshot(1, 10, false), tracker.takeUnsaved())
        tracker.onPage(4, pageCount = 20)
        assertNull(tracker.takeUnsaved())
        // The next chapter is not a visit.
        tracker.begin(chapterId = 2, page = 0, isRead = false)
        tracker.onPage(1, pageCount = 20)
        assertEquals(ChapterProgressTracker.Snapshot(2, 1, false), tracker.takeUnsaved())
    }

    /** Regression: leaving while the next chapter loaded marked it as read without opening it. */
    @Test
    fun nothingIsSavedWhileAnotherChapterLoads() {
        tracker.begin(chapterId = 1, page = 0, isRead = false)
        tracker.onPage(19, pageCount = 20)
        tracker.takeUnsaved()
        tracker.clear()
        tracker.onPage(19, pageCount = 0)
        assertNull(tracker.takeUnsaved())

        tracker.begin(chapterId = 2, page = 0, isRead = false)
        tracker.onPage(1, pageCount = 20)
        assertEquals(ChapterProgressTracker.Snapshot(2, 1, false), tracker.takeUnsaved())
    }
}

class ProgressMergeTest {
    private fun pending(page: Int, isRead: Boolean = false, at: Long = 10_000L) =
        PendingProgressEntity(chapterId = 1, mangaId = 1, lastPageRead = page, isRead = isRead, updatedAt = at)

    @Test
    fun serverWinsWhenThereIsNothingPending() {
        assertEquals(ReadState(15, false), ProgressMerge.merge(ReadState(15, false), 5_000L, null))
    }

    @Test
    fun newerLocalChangeWins() {
        assertEquals(ReadState(3, false), ProgressMerge.merge(ReadState(15, false), 5_000L, pending(3)))
        assertEquals(ProgressPush(3, null), ProgressMerge.pushFor(ReadState(15, false), 5_000L, pending(3)))
    }

    /** Regression: an old offline position overwrote what had been read later on the web. */
    @Test
    fun olderLocalChangeDoesNotOverwriteTheServer() {
        assertEquals(ReadState(15, false), ProgressMerge.merge(ReadState(15, false), 20_000L, pending(3)))
        assertNull(ProgressMerge.pushFor(ReadState(15, false), 20_000L, pending(3)))
    }

    @Test
    fun aChapterFinishedOfflineStaysReadEvenIfTheServerIsNewer() {
        assertEquals(ReadState(2, true), ProgressMerge.merge(ReadState(2, false), 20_000L, pending(19, isRead = true)))
        assertEquals(
            ProgressPush(null, true),
            ProgressMerge.pushFor(ReadState(2, false), 20_000L, pending(19, isRead = true)),
        )
    }

    @Test
    fun explicitlyUnreadIsNotTheSameAsUnfinished() {
        val server = ReadState(19, true)
        assertEquals(ReadState(3, true), ProgressMerge.merge(server, 5_000L, pending(3)))
        val unread = pending(ProgressMerge.MARK_UNREAD_PAGE)
        assertEquals(ReadState(0, false), ProgressMerge.merge(server, 5_000L, unread))
        assertEquals(ProgressPush(0, false), ProgressMerge.pushFor(server, 5_000L, unread))
    }

    @Test
    fun serverTimestampsAreInSeconds() {
        assertEquals(1_700_000_000_000L, ProgressMerge.serverTimeMs("1700000000"))
        assertEquals(0L, ProgressMerge.serverTimeMs(null))
    }
}

class CopiesProgressTest {
    private val entry = PendingProgressEntity(1, 1, ProgressMerge.MARK_READ_PAGE, isRead = true, updatedAt = 10_000)

    /** With a page, Suwayomi would put the copy in the history. */
    @Test
    fun markingACopyNeverSendsAPage() {
        assertEquals(ProgressPush(lastPageRead = null, isRead = true), ProgressMerge.pushFor(entry))
        assertEquals(ReadState(3, true), ProgressMerge.merge(ReadState(3, false), 0, entry))
    }
}
