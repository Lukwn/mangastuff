package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.library.BATCH_META
import com.lukwn.lectormanga.data.library.batchSize
import com.lukwn.lectormanga.data.library.isGathered
import com.lukwn.lectormanga.data.library.isGathering
import com.lukwn.lectormanga.data.network.ChapterRef
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.MetaEntry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same cases as web/src/features/manga/chapter-batch.test.ts. */
class ChapterBatchTest {
    private fun meta(value: String) = listOf(MetaEntry(BATCH_META, value))

    private fun manga(unread: Int, fetchedAt: Long, lastReadAt: Long?, value: String = "5") = MangaCard(
        id = 1,
        title = "Manga",
        status = "ONGOING",
        unreadCount = unread,
        meta = meta(value),
        firstUnreadChapter = if (unread > 0) ChapterRef(id = 1, fetchedAt = fetchedAt.toString()) else null,
        lastReadChapter = lastReadAt?.let { ChapterRef(id = 2, lastReadAt = it.toString()) },
    )

    @Test
    fun sizesFrom2To99AndAnythingElseIsOff() {
        assertEquals(listOf(2, 5, 99), listOf("2", "5", "99").map { batchSize(meta(it)) })
        assertEquals(List(7) { 0 }, listOf("", "0", "1", "100", "2.5", "-3", "x").map { batchSize(meta(it)) })
        assertEquals(0, batchSize(emptyList()))
    }

    @Test
    fun waitsForWhatArrivedOnceUpToDate() {
        assertTrue(isGathering(manga(3, 200, 100)))
        assertTrue(isGathering(manga(3, 200, null)))
        assertFalse(isGathered(manga(3, 200, 100)))
    }

    @Test
    fun isDoneWithEnoughChapters() {
        assertFalse(isGathering(manga(5, 200, 100)))
        assertTrue(isGathered(manga(5, 200, 100)))
    }

    @Test
    fun leavesAloneABatchHalfwayThroughAnUpToDateSeriesAndAnOffOne() {
        assertFalse(isGathering(manga(3, 100, 200)))
        assertFalse(isGathering(manga(0, 200, 100)))
        assertFalse(isGathering(manga(3, 200, 100, "")))
        assertFalse(isGathered(manga(30, 200, 100, "")))
    }

    @Test
    fun doesNotHoldBackTheLastChaptersOfASeriesThatHasEnded() {
        for (status in listOf("COMPLETED", "PUBLISHING_FINISHED", "CANCELLED")) {
            assertFalse(isGathering(manga(3, 200, 100).copy(status = status)))
        }
    }
}
