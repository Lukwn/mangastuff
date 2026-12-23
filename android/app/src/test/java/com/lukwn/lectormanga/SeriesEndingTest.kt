package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.clips.Area
import com.lukwn.lectormanga.data.clips.Clip
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.ui.ending.ReadingSpan
import com.lukwn.lectormanga.ui.ending.SentencePiece
import com.lukwn.lectormanga.ui.ending.endingSentence
import com.lukwn.lectormanga.ui.ending.evenly
import com.lukwn.lectormanga.ui.ending.inReadingOrder
import com.lukwn.lectormanga.ui.ending.isSeriesFinished
import com.lukwn.lectormanga.ui.ending.readCount
import com.lukwn.lectormanga.ui.ending.readingSpan
import com.lukwn.lectormanga.ui.ending.volumeReadings
import java.time.LocalDateTime
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Same cases as web/src/features/ending/series-ending.test.ts. */
class SeriesEndingTest {
    private val now = LocalDateTime.of(2026, 12, 22, 20, 0)
    private fun at(month: Int, day: Int, year: Int = 2026, hour: Int = 12) =
        LocalDateTime.of(year, month, day, hour, 0).atZone(ZoneId.systemDefault()).toEpochSecond().toString()

    private var nextId = 1
    private fun chapter(number: Number, readAt: String? = null, id: Int = nextId++, sourceOrder: Int = id) = Chapter(
        id = id,
        mangaId = 1,
        name = "Cap. $number",
        chapterNumber = number.toDouble(),
        sourceOrder = sourceOrder,
        isRead = readAt != null,
        lastReadAt = readAt ?: "0",
    )

    private fun series(count: Int, read: Int) =
        List(count) { chapter(it + 1, if (it >= count - read) at(12, 1) else null, id = it + 1) }

    private val done = "COMPLETED"

    @Test
    fun `needs a series that is over`() {
        val chapters = series(3, 3)
        assertTrue(isSeriesFinished(done, chapters))
        assertTrue(isSeriesFinished("PUBLISHING_FINISHED", chapters))
        for (status in listOf("ONGOING", "CANCELLED", "ON_HIATUS", "UNKNOWN", "LICENSED", null)) {
            assertFalse(isSeriesFinished(status, chapters))
        }
        assertFalse(isSeriesFinished(done, emptyList()))
    }

    @Test
    fun `needs the last chapter, which may be the one just read`() {
        val chapters = listOf(chapter(1, at(12, 1), id = 1), chapter(2, null, id = 2))
        assertFalse(isSeriesFinished(done, chapters))
        assertTrue(isSeriesFinished(done, chapters, 2))
        // Listed in any order: the last one is the one of highest source order.
        assertTrue(isSeriesFinished(done, chapters.reversed(), 2))
    }

    @Test
    fun `needs 90 percent of the chapters`() {
        assertTrue(isSeriesFinished(done, series(10, 9)))
        assertFalse(isSeriesFinished(done, series(10, 8)))
        assertTrue(isSeriesFinished(done, series(10, 8), 1))
    }

    @Test
    fun `takes the last chapter as read when a copy of it is`() {
        val chapters = listOf(
            chapter(1, at(12, 1), id = 1).copy(scanlator = "A"),
            chapter(2, null, id = 2).copy(scanlator = "A"),
            chapter(2, null, id = 3).copy(scanlator = "B"),
        )
        assertFalse(isSeriesFinished(done, chapters))
        assertTrue(isSeriesFinished(done, chapters, 2))
        assertTrue(isSeriesFinished(done, listOf(chapters[0], chapters[1].copy(isRead = true), chapters[2])))
    }

    @Test
    fun `counts the scanlations of a chapter once`() {
        val chapters = listOf(
            chapter(1, at(12, 1), id = 1),
            chapter(1, null, id = 2),
            chapter(1, null, id = 3),
            chapter(1.5, at(12, 2), id = 4),
        )
        assertTrue(isSeriesFinished(done, chapters))
        assertEquals(2, readCount(chapters, null))
    }

    @Test
    fun `counts the ones without a number one by one`() {
        val chapters = listOf(chapter(-1, null, id = 1), chapter(-1, at(12, 1), id = 2))
        assertFalse(isSeriesFinished(done, chapters))
        assertEquals(2, readCount(chapters, 1))
    }

    @Test
    fun `counts calendar days, both included`() {
        val chapters = listOf(chapter(1, at(11, 6, 2026, 23)), chapter(2, at(12, 22, 2026, 1)))
        assertEquals(47, readingSpan(chapters, null, now)?.days)
        assertEquals(1, readingSpan(listOf(chapter(1, at(3, 3))), null, now)?.days)
    }

    @Test
    fun `takes the chapter just read as read now`() {
        val chapters = listOf(chapter(1, at(12, 20), id = 1), chapter(2, at(1, 1), id = 2))
        val span = readingSpan(chapters, 2, now)!!
        assertEquals(now, span.end)
        assertEquals(3, span.days)
    }

    @Test
    fun `says nothing when too few have a date`() {
        val dated = listOf(chapter(1, at(12, 1)), chapter(2, at(12, 2)), chapter(3, at(12, 3)))
        assertNotNull(readingSpan(dated + chapter(4, "0") + chapter(5, "0"), null, now))
        assertNull(readingSpan(dated + chapter(4, "0") + chapter(5, "0") + chapter(6, "0"), null, now))
        assertNull(readingSpan(emptyList(), null, now))
    }

    private fun text(pieces: List<SentencePiece>) = pieces.joinToString("") { it.text }
    private fun day(year: Int, month: Int, day: Int) = LocalDateTime.of(year, month, day, 0, 0)

    @Test
    fun `tells how long it took`() {
        val pieces = endingSentence(127, ReadingSpan(day(2026, 11, 6), now, 47), now)
        assertEquals("127 capítulos en 47 días. Empezaste el 6 de noviembre y has acabado hoy.", text(pieces))
        assertEquals(
            listOf("127 capítulos", "47 días.", "6 de noviembre", "hoy."),
            pieces.filter { it.strong }.map { it.text },
        )
    }

    @Test
    fun `names the last day when it was not today, and other years`() {
        assertEquals(
            "3 capítulos en 410 días. Empezaste el 6 de noviembre de 2025 y acabaste el 20 de diciembre.",
            text(endingSentence(3, ReadingSpan(day(2025, 11, 6), day(2026, 12, 20), 410), now)),
        )
    }

    @Test
    fun `has its own words for one day and one chapter`() {
        assertEquals("12 capítulos en un solo día, hoy.", text(endingSentence(12, ReadingSpan(now, now, 1), now)))
        val march = day(2026, 3, 3)
        assertEquals(
            "Un capítulo en un solo día, el 3 de marzo.",
            text(endingSentence(1, ReadingSpan(march, march, 1), now)),
        )
        assertEquals("127 capítulos.", text(endingSentence(127, null, now)))
    }

    private fun volume(first: Int, last: Int) = listOf(first.toDouble(), last.toDouble())

    private fun captionOf(vararg dates: String?) = volumeReadings(
        listOf(volume(1, dates.size)),
        dates.mapIndexed { index, date -> chapter(index + 1, date) },
        null,
        now,
    ).readings[0].caption

    @Test
    fun `words the days of each volume`() {
        assertEquals("Del tirón, el 28 de noviembre.", captionOf(at(11, 28), at(11, 28)))
        assertEquals("El 28 de noviembre.", captionOf(at(11, 28)))
        assertEquals("El 14 y el 15 de noviembre.", captionOf(at(11, 15), at(11, 14)))
        assertEquals("El 30 de noviembre y el 1 de diciembre.", captionOf(at(11, 30), at(12, 1)))
        assertEquals("Del 6 al 8 de noviembre.", captionOf(at(11, 6), at(11, 7), at(11, 8)))
        assertEquals("Del 28 de noviembre al 3 de diciembre.", captionOf(at(11, 28), at(11, 30), at(12, 3)))
        assertEquals("El 14 y el 15 de noviembre de 2025.", captionOf(at(11, 14, 2025), at(11, 15, 2025)))
        assertEquals("El 31 de diciembre de 2025 y el 1 de enero.", captionOf(at(12, 31, 2025), at(1, 1)))
    }

    @Test
    fun `needs a date for half of the chapters of the volume`() {
        assertEquals("El 28 de noviembre.", captionOf(at(11, 28), null))
        assertNull(captionOf(at(11, 28), null, "0"))
    }

    @Test
    fun `merges scanlations and takes decimals in the range`() {
        val chapters = listOf(chapter(1, at(11, 28)), chapter(1, at(11, 28)), chapter(1.5, at(11, 28)), chapter(9, at(11, 1)))
        val readings = volumeReadings(listOf(volume(1, 2), null), chapters, null, now).readings
        assertEquals(2, readings[0].chapters)
        assertEquals(1, readings[0].days)
        assertNull(readings[1].caption)
    }

    @Test
    fun `picks the fastest one - fewest days, then most chapters, then the last`() {
        val chapters = listOf(
            chapter(1, at(11, 1)),
            chapter(2, at(11, 2)),
            chapter(3, at(11, 3)),
            chapter(4, at(11, 3)),
            chapter(5, at(11, 4)),
            chapter(6, at(11, 4)),
        )
        fun fastest(vararg volumes: List<Double>) = volumeReadings(volumes.toList(), chapters, null, now).fastest
        assertEquals(1, fastest(volume(1, 2), volume(3, 4), volume(5, 5)))
        assertEquals(2, fastest(volume(1, 2), volume(3, 4), volume(5, 6)))
        assertEquals(0, fastest(volume(20, 30)))
    }

    @Test
    fun `orders clippings by chapter and page, and spreads a sample`() {
        val chapters = listOf(chapter(1, id = 10, sourceOrder = 1), chapter(2, id = 11, sourceOrder = 2))
        fun clip(id: String, chapterId: Int, page: Int) =
            Clip(id, 1, "Vagabond", chapterId, "", page, 10, Area(0f, 0f, 1f, 1f), 1, 1, 0)
        val clips = listOf(clip("gone", 99, 0), clip("b", 11, 1), clip("a2", 10, 5), clip("a1", 10, 2))
        assertEquals(listOf("a1", "a2", "b", "gone"), inReadingOrder(clips, chapters).map { it.id })
        assertEquals(listOf(0, 3, 6, 9), evenly((0..9).toList(), 4))
        assertEquals(listOf(1, 2), evenly(listOf(1, 2), 4))
    }
}
