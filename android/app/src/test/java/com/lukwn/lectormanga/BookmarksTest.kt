package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.network.BookmarkedChapter
import com.lukwn.lectormanga.data.network.ChapterManga
import com.lukwn.lectormanga.ui.clips.BookmarkLabel
import com.lukwn.lectormanga.ui.clips.bookmarkLabel
import com.lukwn.lectormanga.ui.clips.bookmarkStatus
import com.lukwn.lectormanga.ui.clips.groupBookmarks
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Test

/** The cases of `bookmark-utils.test.ts`. */
class BookmarksTest {
    private fun bookmark(id: Int, mangaId: Int = 1) = BookmarkedChapter(
        id = id,
        name = "Chapter $id",
        chapterNumber = id.toDouble(),
        manga = ChapterManga(mangaId, "Manga $mangaId"),
    )

    @Test
    fun `puts the manga read last first and the highest number first`() {
        val groups = groupBookmarks(
            listOf(
                bookmark(1, 1).copy(lastReadAt = "100"),
                bookmark(2, 2).copy(lastReadAt = "300"),
                bookmark(3, 1).copy(lastReadAt = "200"),
            ),
        )
        assertEquals(listOf(2, 1), groups.map { it.manga.id })
        assertEquals(listOf(3, 1), groups[1].chapters.map { it.id })
    }

    @Test
    fun `only keeps what the name says besides the number`() {
        assertEquals(BookmarkLabel("59", ""), bookmarkLabel(bookmark(59)))
        assertEquals("The duel", bookmarkLabel(bookmark(59).copy(name = "Chapter 59: The duel")).title)
    }

    @Test
    fun `shows the name when there is no number`() {
        assertEquals(BookmarkLabel(null, "Extra"), bookmarkLabel(bookmark(1).copy(name = "Extra", chapterNumber = -1.0)))
    }

    private fun status(chapter: BookmarkedChapter) =
        bookmarkStatus(chapter, LocalDate.of(2026, 12, 23), ZoneOffset.UTC)

    @Test
    fun `dates what was read, with the year only if it is another one`() {
        fun read(date: String) = status(
            bookmark(1).copy(isRead = true, lastReadAt = LocalDateTime.parse(date).toEpochSecond(ZoneOffset.UTC).toString()),
        )
        assertEquals("Leído el 19 de diciembre", read("2026-12-19T12:00:00"))
        assertEquals("Leído el 2 de marzo de 2025", read("2025-03-02T12:00:00"))
    }

    @Test
    fun `says where it was left, or that it is unread`() {
        assertEquals("Página 9 de 22", status(bookmark(1).copy(lastPageRead = 8, pageCount = 22)))
        assertEquals("Sin leer", status(bookmark(1)))
    }
}
