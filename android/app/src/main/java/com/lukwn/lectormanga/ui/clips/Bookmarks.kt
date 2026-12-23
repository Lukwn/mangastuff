package com.lukwn.lectormanga.ui.clips

import com.lukwn.lectormanga.data.network.BookmarkedChapter
import com.lukwn.lectormanga.data.network.ChapterManga
import com.lukwn.lectormanga.ui.common.ChapterLabel
import java.text.Collator
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

// The web has the same in `bookmark-utils.ts`: change both.

data class BookmarkGroup(val manga: ChapterManga, val chapters: List<BookmarkedChapter>)

/** [number] is printed big (null if the source gives none); [title] is what the name adds. */
data class BookmarkLabel(val number: String?, val title: String)

private val SPANISH = Locale("es", "ES")
private val SAME_YEAR = DateTimeFormatter.ofPattern("d 'de' MMMM", SPANISH)
private val OTHER_YEAR = DateTimeFormatter.ofPattern("d 'de' MMMM 'de' yyyy", SPANISH)

private fun lastRead(chapter: BookmarkedChapter) = chapter.lastReadAt.toLongOrNull() ?: 0L

/** By manga, the one read last first; inside, the highest number first. */
fun groupBookmarks(bookmarks: List<BookmarkedChapter>): List<BookmarkGroup> {
    val collator = Collator.getInstance(SPANISH)
    val order = compareByDescending<BookmarkGroup> { group -> group.chapters.maxOf(::lastRead) }
        .thenComparator { a, b -> collator.compare(a.manga.title, b.manga.title) }
    return bookmarks.groupBy { it.manga.id }.values
        .map { chapters ->
            val sorted = chapters.sortedWith(
                compareByDescending<BookmarkedChapter> { it.chapterNumber }.thenByDescending { it.id },
            )
            BookmarkGroup(chapters.first().manga, sorted)
        }
        .sortedWith(order)
}

fun bookmarkLabel(chapter: BookmarkedChapter): BookmarkLabel {
    val number = ChapterLabel.number(chapter.chapterNumber)
    val title = if (number == null) chapter.name else ChapterLabel.title(chapter.name, chapter.chapterNumber)
    return BookmarkLabel(number, title)
}

fun bookmarkStatus(chapter: BookmarkedChapter, today: LocalDate, zone: ZoneId = ZoneId.systemDefault()): String {
    if (chapter.isRead) {
        val seconds = lastRead(chapter)
        if (seconds <= 0) return "Leído"
        val date = Instant.ofEpochSecond(seconds).atZone(zone).toLocalDate()
        return "Leído el " + (if (date.year == today.year) SAME_YEAR else OTHER_YEAR).format(date)
    }
    if (chapter.lastPageRead > 0) {
        val page = chapter.lastPageRead + 1
        return if (chapter.pageCount > 0) "Página $page de ${chapter.pageCount}" else "Página $page"
    }
    return "Sin leer"
}
