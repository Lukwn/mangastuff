package com.lukwn.lectormanga.ui.issue

import android.content.Context
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.data.library.Issue
import com.lukwn.lectormanga.data.library.IssueSeries
import com.lukwn.lectormanga.data.library.entryOf
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.ui.common.ChapterLabel
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** What the front page prints. */
data class IssueFront(
    val number: Int,
    val date: String,
    val title: String,
    val art: String?,
    /** Title and chapter of the others. */
    val rest: List<Pair<String, String>>,
)

fun Issue.front(context: Context, resolveUrl: (String?) -> String?): IssueFront {
    val lead = series.first().manga
    return IssueFront(
        number = number,
        date = context.getString(R.string.issue_date, number, dayAndMonth(date)),
        title = lead.title,
        art = resolveUrl(lead.cover),
        rest = series.drop(1).map { it.manga.title to chapterNumber(it.chapters.first()) },
    )
}

fun dayAndMonth(date: LocalDate): String =
    date.format(DateTimeFormatter.ofPattern("d 'de' MMMM", Locale("es", "ES")))

fun chapterNumber(chapter: Chapter): String = ChapterLabel.number(chapter.chapterNumber) ?: "·"

/** «214», or «214–215» with several chapters. */
fun numbers(series: IssueSeries): String {
    val first = chapterNumber(series.chapters.first())
    val last = chapterNumber(series.chapters.last())
    return if (first == last) first else "$first–$last"
}

/** Null unless the pages of every one of them are known. */
fun pagesOf(chapters: List<Chapter>): Int? =
    if (chapters.all { it.pageCount > 0 }) chapters.sumOf { it.pageCount } else null

fun pagesLabel(context: Context, pages: Int): String =
    context.resources.getQuantityString(R.plurals.issue_pages, pages, pages)

/** Under the title of a series; empty when there is nothing to say. */
fun seriesDetail(context: Context, series: IssueSeries): String {
    val count = series.chapters.size
    val chapters = if (count > 1) context.resources.getQuantityString(R.plurals.issue_chapters, count, count) else null
    return listOfNotNull(chapters, pagesOf(series.chapters)?.let { pagesLabel(context, it) }).joinToString(" · ")
}

/** One segment of the edge of the magazine: how wide, how much is read, and the cover it takes its tone from. */
data class EdgePart(val art: String?, val weight: Float, val read: Float)

/** The chapter being read, if any, counts up to its page. */
fun Issue.edge(
    resolveUrl: (String?) -> String?,
    chapterId: Int = 0,
    page: Int = 0,
    totalPages: Int = 0,
): List<EdgePart> {
    fun pages(chapter: Chapter) = if (chapter.id == chapterId && totalPages > 0) totalPages else chapter.pageCount
    val known = series.all { item -> item.chapters.all { pages(it) > 0 } }
    return series.map { item ->
        fun size(chapter: Chapter) = if (known) pages(chapter).toFloat() else 1f
        val total = item.chapters.map(::size).sum()
        val read = item.chapters.map { chapter ->
            val share = when {
                chapter.id == chapterId && totalPages > 0 -> ((page + 1f) / totalPages).coerceAtMost(1f)
                chapter.isRead -> 1f
                else -> 0f
            }
            size(chapter) * share
        }.sum()
        EdgePart(resolveUrl(item.manga.cover), if (known) total else 1f, read / total)
    }
}

/** The number of the chapter where a series is entered. */
fun entryNumber(series: IssueSeries): String = chapterNumber(entryOf(series))
