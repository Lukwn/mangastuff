package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.library.BATCH_META
import com.lukwn.lectormanga.data.network.ChapterRef
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.MetaEntry
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.home.HomeNews
import java.time.LocalDateTime
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class HomeNewsTest {
    private val now = 1_800_000_000_000L
    private val day = 86_400_000L

    private fun manga(id: Int, daysAgo: Long?, unread: Int = 2, number: Double = id.toDouble()) = MangaCard(
        id = id,
        title = "Manga $id",
        unreadCount = unread,
        latestUploadedChapter = daysAgo?.let {
            ChapterRef(id = id, uploadDate = (now - it * day).toString(), chapterNumber = number)
        },
    )

    private fun summaryOf(vararg mangas: MangaCard) = HomeNews.of(mangas.toList(), now)?.summary

    @Test
    fun onlyUnreadAndDatedMangasNewestFirst() {
        val news = HomeNews.of(
            listOf(
                manga(1, 5),
                manga(2, 1),
                manga(3, 0, unread = 0),
                manga(4, null),
                manga(5, 0).copy(latestUploadedChapter = ChapterRef(id = 5, uploadDate = "0")),
            ),
            now,
        )!!
        assertEquals(listOf(2, 1), news.items.map { it.manga.id })
        assertEquals("2", news.items[0].number)
    }

    @Test
    fun sixAreShownAndSummed() {
        val news = HomeNews.of((1..20).map { manga(it, 0) }, now)!!
        assertEquals((1..6).toList(), news.items.map { it.manga.id })
        assertEquals("6 mangas con capítulo esta semana.", news.summary)
    }

    @Test
    fun nothingToShow() {
        assertNull(HomeNews.of(emptyList(), now))
        assertNull(HomeNews.of(listOf(manga(1, 1, unread = 0)), now))
    }

    @Test
    fun theSummarySaysWhatCameOut() {
        assertEquals("Esta semana no ha salido nada. Esto es lo último.", summaryOf(manga(1, 7)))
        assertEquals("Un capítulo esta semana.", summaryOf(manga(1, 6)))
        assertEquals("2 mangas con capítulo esta semana.", summaryOf(manga(1, 0), manga(2, 1)))
        assertEquals("Un capítulo esta semana. Uno te pone al día.", summaryOf(manga(1, 0, unread = 1)))
        assertEquals(
            "2 mangas con capítulo esta semana. 2 te ponen al día.",
            summaryOf(manga(1, 0, unread = 1), manga(2, 1, unread = 1)),
        )
    }

    @Test
    fun theGatheringOnesAreLeftOutAndTheGatheredSaySo() {
        fun batched(id: Int, unread: Int) = manga(id, 0, unread = unread).copy(
            meta = listOf(MetaEntry(BATCH_META, "5")),
            firstUnreadChapter = ChapterRef(id = id, fetchedAt = "200"),
        )
        val news = HomeNews.of(listOf(batched(1, 1), batched(2, 6), manga(3, 1)), now)!!
        assertEquals(listOf(2, 3), news.items.map { it.manga.id })
        assertEquals("6 capítulos listos", news.items[0].whenText)
        assertEquals("ayer", news.items[1].whenText)
        assertEquals("2 mangas con capítulo esta semana.", news.summary)
    }

    @Test
    fun aChapterWithoutNumberShowsADash() {
        assertEquals("—", HomeNews.of(listOf(manga(1, 0, number = -1.0)), now)!!.items[0].number)
        assertEquals("12.5", HomeNews.of(listOf(manga(1, 0, number = 12.5)), now)!!.items[0].number)
    }

    @Test
    fun daysAreCountedByTheCalendar() {
        val today = LocalDateTime.of(2026, 12, 22, 0, 30)
        fun millis(date: LocalDateTime) = date.toInstant(ZoneOffset.UTC).toEpochMilli()
        fun said(daysAgo: Long) =
            FormatUtils.relativeDay(millis(today.minusDays(daysAgo)), millis(today), ZoneOffset.UTC)

        // Only an hour before, but the day before.
        assertEquals("ayer", FormatUtils.relativeDay(millis(today.minusHours(1)), millis(today), ZoneOffset.UTC))
        assertEquals(
            listOf("hoy", "hoy", "ayer", "anteayer", "hace 3 días", "hace 29 días"),
            listOf(-2L, 0L, 1L, 2L, 3L, 29L).map(::said),
        )
        assertEquals(
            listOf("el mes pasado", "el mes pasado", "hace 2 meses", "hace 12 meses"),
            listOf(30L, 45L, 46L, 364L).map(::said),
        )
        assertEquals(
            listOf("el año pasado", "el año pasado", "hace 2 años"),
            listOf(365L, 547L, 548L).map(::said),
        )
    }
}
