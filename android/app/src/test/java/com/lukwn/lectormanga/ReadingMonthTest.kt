package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.network.ChapterManga
import com.lukwn.lectormanga.data.network.ChapterWithManga
import com.lukwn.lectormanga.ui.history.MonthCell
import com.lukwn.lectormanga.ui.history.ReadingMonth
import com.lukwn.lectormanga.ui.history.monthRange
import com.lukwn.lectormanga.ui.history.readingMonth
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The same cases as reading-month.test.ts. */
class ReadingMonthTest {
    private val zone = ZoneId.of("Europe/Madrid")
    private val december = YearMonth.of(2026, 12) // The 1st is a Tuesday.
    private var nextId = 1

    private fun read(day: Int, mangaId: Int, times: Int = 1) = List(times) { index ->
        val at = LocalDateTime.of(2026, 12, day, 20, index).atZone(zone).toEpochSecond()
        ChapterWithManga(id = nextId++, lastReadAt = at.toString(), name = "", manga = ChapterManga(mangaId, "Manga $mangaId"))
    }

    private fun month(readings: List<ChapterWithManga>, today: LocalDate) = readingMonth(readings, december, today, zone)

    private fun outline(month: ReadingMonth) = month.cells.map { cell ->
        when (cell) {
            is MonthCell.Panel -> "${cell.day}:${cell.manga.id}x${cell.counts.joinToString("+")}"
            is MonthCell.Quiet -> "${cell.day}"
            is MonthCell.Blank -> "_${cell.span}"
        }
    }

    @Test
    fun joinsDaysInARowWithTheSameMangaAndStopsToday() {
        val month = month(read(1, 7, 3) + read(2, 7) + read(4, 9), december.atDay(5))
        assertEquals(listOf("_1", "1:7x3+1", "3", "4:9x1", "5"), outline(month))
        assertEquals(listOf(1, 5, 3), listOf(month.rest, month.chapters, month.days))
        assertEquals(7 to 4, month.top!!.manga.id to month.top!!.chapters)
    }

    @Test
    fun startsAnotherPanelOnMonday() {
        val month = month(read(6, 7) + read(7, 7), december.atDay(7))
        assertEquals(listOf("6:7x1", "7:7x1"), outline(month).takeLast(2))
        assertEquals(1, (month.cells.last() as MonthCell.Panel).repeat)
    }

    @Test
    fun givesTheDayToTheMangaReadMostCountingThemAll() {
        val month = month(read(1, 7) + read(1, 9, 2), december.atDay(1))
        assertEquals(listOf("_1", "1:9x3"), outline(month))
    }

    @Test
    fun showsWholeTheMonthsThatAreOver() {
        val month = month(emptyList(), LocalDate.of(2027, 1, 3))
        assertEquals(MonthCell.Quiet(31), month.cells.last())
        assertEquals(3, month.rest)
        assertNull(month.top)
    }

    @Test
    fun aMonthGoesFromItsFirstSecondToThatOfTheNextOne() {
        val (from, to) = monthRange(december, zone)
        assertEquals(december.atDay(1), Instant.ofEpochSecond(from).atZone(zone).toLocalDate())
        assertEquals(LocalDate.of(2027, 1, 1), Instant.ofEpochSecond(to).atZone(zone).toLocalDate())
    }
}
