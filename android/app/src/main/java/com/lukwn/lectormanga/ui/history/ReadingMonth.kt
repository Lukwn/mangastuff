package com.lukwn.lectormanga.ui.history

import com.lukwn.lectormanga.data.network.ChapterManga
import com.lukwn.lectormanga.data.network.ChapterWithManga
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId

// Mirrors web/src/features/history/reading-month.ts: change both together.

/** What takes up the calendar, in order. Columns go from Monday (0) to Sunday (6). */
sealed interface MonthCell {
    data class Blank(val span: Int) : MonthCell

    data class Quiet(val day: Int) : MonthCell

    /** Days in a row, in the same week, in which this manga was the one read most. */
    data class Panel(
        val day: Int,
        val manga: ChapterManga,
        val days: List<DayCount>,
        /** Earlier panels of the same manga and width kind (one day or several). */
        val repeat: Int,
    ) : MonthCell
}

data class MonthTop(val manga: ChapterManga, val chapters: Int)

data class DayCount(
    /** Of the panel's manga. */
    val chapters: Int,
    /** The rest of the mangas read that day, most read first. */
    val others: List<MonthTop> = emptyList(),
)

data class ReadingMonth(
    val cells: List<MonthCell>,
    /** Columns left over in the last row. */
    val rest: Int,
    val chapters: Int,
    val days: Int,
    val top: MonthTop?,
)

/** Limits of a month in Unix seconds. */
fun monthRange(month: YearMonth, zone: ZoneId): Pair<Long, Long> {
    fun seconds(of: YearMonth) = of.atDay(1).atStartOfDay(zone).toEpochSecond()
    return seconds(month) to seconds(month.plusMonths(1))
}

private class Tally(val manga: ChapterManga, var chapters: Int = 0)

/** A month as a page of panels: reading the same manga for days draws one wide panel. */
fun readingMonth(readings: List<ChapterWithManga>, month: YearMonth, today: LocalDate, zone: ZoneId): ReadingMonth {
    val byDay = HashMap<Int, LinkedHashMap<Int, Tally>>()
    val byManga = LinkedHashMap<Int, Tally>()
    var chapters = 0
    for (reading in readings) {
        val seconds = reading.lastReadAt?.toLongOrNull() ?: continue
        val day = Instant.ofEpochSecond(seconds).atZone(zone).dayOfMonth
        val manga = reading.manga
        byDay.getOrPut(day, ::LinkedHashMap).getOrPut(manga.id) { Tally(manga) }.chapters++
        byManga.getOrPut(manga.id) { Tally(manga) }.chapters++
        chapters++
    }

    val lastDay = if (YearMonth.from(today) == month) today.dayOfMonth else month.lengthOfMonth()
    val offset = month.atDay(1).dayOfWeek.value - 1
    val cells = ArrayList<MonthCell>()
    if (offset > 0) cells += MonthCell.Blank(offset)

    for (day in 1..lastDay) {
        val mangas = byDay[day]?.values
        if (mangas.isNullOrEmpty()) {
            cells += MonthCell.Quiet(day)
            continue
        }
        // Stable: on a tie, the one read first stays ahead.
        val ranked = mangas.sortedByDescending { it.chapters }
        val manga = ranked.first().manga
        val read = DayCount(ranked.first().chapters, ranked.drop(1).map { MonthTop(it.manga, it.chapters) })
        val previous = cells.lastOrNull()
        val monday = (offset + day - 1) % 7 == 0
        if (!monday && previous is MonthCell.Panel && previous.manga.id == manga.id) {
            cells[cells.lastIndex] = previous.copy(days = previous.days + read)
            continue
        }
        cells += MonthCell.Panel(day, manga, listOf(read), repeat = 0)
    }

    // Numbered once built: a panel only turns wide when the next day joins it.
    val drawn = HashMap<Pair<Int, Boolean>, Int>()
    for ((i, cell) in cells.withIndex()) {
        if (cell !is MonthCell.Panel) continue
        val key = cell.manga.id to (cell.days.size > 1)
        val repeat = drawn[key] ?: 0
        drawn[key] = repeat + 1
        cells[i] = cell.copy(repeat = repeat)
    }

    return ReadingMonth(
        cells = cells,
        rest = (7 - (offset + lastDay) % 7) % 7,
        chapters = chapters,
        days = byDay.size,
        top = byManga.values.maxByOrNull { it.chapters }?.let { MonthTop(it.manga, it.chapters) },
    )
}
