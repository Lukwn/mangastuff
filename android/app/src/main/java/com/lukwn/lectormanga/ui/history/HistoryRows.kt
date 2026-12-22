package com.lukwn.lectormanga.ui.history

import com.lukwn.lectormanga.data.network.ChapterWithManga
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

sealed interface HistoryRow {
    data class Day(val date: LocalDate) : HistoryRow

    /** Chapters of one manga read in a row: the last one, and how many more there were. */
    data class Reading(val chapter: ChapterWithManga, val more: Int) : HistoryRow
}

object HistoryRows {
    /**
     * Rows for a history sorted from last to first. Reading ten chapters in a row is one
     * row, not ten (same rule as the web, history-utils.ts).
     */
    fun build(chapters: List<ChapterWithManga>, zone: ZoneId): List<HistoryRow> {
        val rows = ArrayList<HistoryRow>()
        var day: LocalDate? = null
        for (chapter in chapters) {
            val seconds = chapter.lastReadAt?.toLongOrNull() ?: continue
            val date = Instant.ofEpochSecond(seconds).atZone(zone).toLocalDate()
            if (date != day) {
                day = date
                rows += HistoryRow.Day(date)
            }
            val last = rows.last()
            if (last is HistoryRow.Reading && last.chapter.manga.id == chapter.manga.id) {
                rows[rows.lastIndex] = last.copy(more = last.more + 1)
            } else {
                rows += HistoryRow.Reading(chapter, 0)
            }
        }
        return rows
    }
}
