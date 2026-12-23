package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.library.BATCH_META
import com.lukwn.lectormanga.data.library.IssueRecord
import com.lukwn.lectormanga.data.library.chaptersAhead
import com.lukwn.lectormanga.data.library.composeIssue
import com.lukwn.lectormanga.data.library.entryOf
import com.lukwn.lectormanga.data.library.isNewIssueDue
import com.lukwn.lectormanga.data.library.issueCandidates
import com.lukwn.lectormanga.data.library.lastSunday
import com.lukwn.lectormanga.data.library.openedIssue
import com.lukwn.lectormanga.data.library.parseIssueRecord
import com.lukwn.lectormanga.data.library.placeIn
import com.lukwn.lectormanga.data.library.recordOf
import com.lukwn.lectormanga.data.library.seriesLeft
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.network.ChapterRef
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.MetaEntry
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same rules as web/src/features/issue/weekly-issue.ts. */
class WeeklyIssueTest {
    private val zone = ZoneId.of("Europe/Madrid")

    private fun at(day: Int, hour: Int = 12, minute: Int = 0) =
        LocalDateTime.of(2026, 12, day, hour, minute).atZone(zone).toInstant().toEpochMilli()

    /** A Wednesday; the Sunday before is the 20th. */
    private val now = at(23)
    private val fresh = at(22) / 1000

    private fun manga(
        id: Int,
        unread: Int = 1,
        reached: Int = 10,
        lastReadAt: Long = 1,
        batch: String? = null,
        group: String? = null,
    ) = MangaCard(
        id = id,
        title = "Manga $id",
        unreadCount = unread,
        meta = listOfNotNull(batch?.let { MetaEntry(BATCH_META, it) }),
        latestReadChapter = ChapterRef(id = id * 100, sourceOrder = 10, chapterNumber = reached.toDouble()),
        lastReadChapter = ChapterRef(id = id * 100, lastReadAt = lastReadAt.toString(), scanlator = group),
    )

    private fun chapter(
        manga: Int,
        order: Int,
        number: Double = order.toDouble(),
        group: String? = null,
        fetchedAt: Long = fresh,
        read: Boolean = false,
        pages: Int = -1,
    ) = Chapter(
        id = manga * 100 + order + (if (group == "B") 50 else 0),
        mangaId = manga,
        name = "Cap. $order",
        chapterNumber = number,
        sourceOrder = order,
        scanlator = group,
        isRead = read,
        pageCount = pages,
        fetchedAt = fetchedAt.toString(),
    )

    private fun compose(
        library: List<MangaCard>,
        chapters: List<Chapter> = library.map { chapter(it.id, 11) },
        previous: IssueRecord? = null,
        time: Long = now,
    ) = composeIssue(library, chapters, previous, time, zone)

    private fun record(openedAt: Long, leads: List<Int> = emptyList(), number: Int = 3) =
        IssueRecord(number, openedAt / 1000, listOf(IssueRecord.Entry(1, listOf(111))), leads)

    private fun two() = listOf(manga(1, reached = 20), manga(2, reached = 5))

    @Test
    fun oneComesOutEverySundayAtMidnight() {
        assertEquals(LocalDate.of(2026, 12, 20), lastSunday(now, zone))
        assertEquals(LocalDate.of(2026, 12, 20), lastSunday(at(20, 0, 0), zone))
        assertEquals(LocalDate.of(2026, 12, 13), lastSunday(at(19, 23, 59), zone))
        assertTrue(isNewIssueDue(null, now, zone))
        assertTrue(isNewIssueDue(record(at(19, 23, 59)), now, zone))
        assertFalse(isNewIssueDue(record(at(20, 0, 0)), now, zone))
        assertNull(compose(two(), previous = record(at(21))))
    }

    @Test
    fun theFirstOneTakesTheWeekBeforeItsSunday() {
        val issue = compose(two())!!
        assertEquals(1, issue.number)
        assertEquals(LocalDate.of(2026, 12, 20), issue.date)
        assertEquals(listOf(1, 2), issue.series.map { it.manga.id })
        assertNull(issue.record)
        val old = two().map { chapter(it.id, 11, fetchedAt = at(12) / 1000) }
        assertNull(compose(two(), old))
    }

    @Test
    fun aLaterOneNeedsSomethingSinceTheLastWasOpened() {
        val previous = record(at(14))
        val chapters = listOf(chapter(1, 11, fetchedAt = at(13) / 1000), chapter(2, 11))
        assertNull(compose(two(), chapters, previous))
        val gathered = chapters + chapter(1, 12)
        val issue = compose(two().map { it.copy(unreadCount = 2) }, gathered, previous)!!
        assertEquals(4, issue.number)
        assertEquals(listOf(111, 112), issue.series.first().chapters.map { it.id })
    }

    @Test
    fun itTakesTwoSeriesAndNoneThatIsNotUpToDate() {
        assertNull(compose(listOf(manga(1))))
        val library = listOf(
            manga(1),
            manga(2),
            manga(3, unread = 31),
            manga(4, lastReadAt = 0),
            manga(5, batch = "3"),
            manga(6, unread = 0),
        )
        assertEquals(listOf(1, 2), issueCandidates(library).map { it.id })
        val many = (11..15).map { chapter(2, it) }
        assertNull(compose(two(), many + chapter(1, 11)))
        assertEquals(2, compose(two(), many.drop(1) + chapter(1, 11))!!.series.size)
    }

    @Test
    fun eachChapterGoesOnceByTheGroupBeingReadAndNothingBehind() {
        val chapters = listOf(
            chapter(1, 4),
            chapter(1, 12, number = 8.0, group = "B"),
            chapter(1, 11, number = 8.0, group = "A"),
            chapter(1, 13, number = 9.0, group = "A", read = true),
        )
        assertEquals(listOf("B"), chaptersAhead(manga(1, group = "B"), chapters).map { it.scanlator })
        assertEquals(listOf("A"), chaptersAhead(manga(1), chapters).map { it.scanlator })
    }

    @Test
    fun theLastFrontPagesRest() {
        val library = listOf(manga(1, reached = 30), manga(2, reached = 20), manga(3, reached = 10))
        fun leads(vararg ids: Int) = compose(library, previous = record(at(14), ids.toList()))!!.series.map { it.manga.id }
        assertEquals(listOf(2, 1, 3), leads(1))
        assertEquals(listOf(3, 1, 2), leads(1, 2))
        // With two series only one can rest.
        assertEquals(listOf(2, 1), compose(two(), previous = record(at(14), listOf(1, 2)))!!.series.map { it.manga.id })
    }

    @Test
    fun whatIsWrittenDownIsReadBack() {
        val issue = compose(two())!!
        val written = recordOf(issue, record(at(14), listOf(2, 9)), now)
        assertEquals(listOf(1, 2), written.leads)
        assertEquals(now / 1000, written.openedAt)
        assertEquals(written, parseIssueRecord(written.toJson()))
        assertEquals(
            record(at(21), listOf(12, 7)),
            parseIssueRecord("""{"number":3,"openedAt":${at(21) / 1000},"series":[{"manga":1,"chapters":[111]}],"leads":[12,7]}"""),
        )
    }

    @Test
    fun whatIsNotAWholeRecordIsNone() {
        val series = """[{"manga":1,"chapters":[1]}]"""
        listOf(
            null,
            "",
            "x",
            "[]",
            """{"number":0,"openedAt":5,"series":$series,"leads":[]}""",
            """{"number":"3","openedAt":5,"series":$series,"leads":[]}""",
            """{"number":3,"series":$series,"leads":[]}""",
            """{"number":3,"openedAt":5,"series":[{"manga":1,"chapters":[]}],"leads":[]}""",
            """{"number":3,"openedAt":5,"series":[{"manga":1}],"leads":[]}""",
            """{"number":3,"openedAt":5,"series":$series,"leads":[1.5]}""",
            """{"number":3,"openedAt":5,"series":$series}""",
        ).forEach { assertNull(it, parseIssueRecord(it)) }
    }

    @Test
    fun anOpenedOneForgetsWhatLeftTheLibrary() {
        val record = IssueRecord(
            2,
            at(21) / 1000,
            listOf(IssueRecord.Entry(1, listOf(111, 112)), IssueRecord.Entry(9, listOf(911))),
            emptyList(),
        )
        val chapters = listOf(chapter(1, 11, read = true), chapter(9, 11))
        val issue = openedIssue(record, two(), chapters, zone)!!
        assertEquals(listOf(1), issue.series.map { it.manga.id })
        assertEquals(listOf(111), issue.series.single().chapters.map { it.id })
        assertEquals(LocalDate.of(2026, 12, 20), issue.date)
        assertTrue(seriesLeft(issue).isEmpty())
        assertEquals(111, entryOf(issue.series.single()).id)
        assertNull(openedIssue(record, listOf(manga(2)), chapters, zone))
    }

    @Test
    fun aChapterHasItsPlace() {
        val issue = compose(two(), listOf(chapter(1, 11), chapter(1, 12), chapter(2, 11)))!!
        val first = placeIn(issue, 111)!!
        assertNull(first.previous)
        assertEquals(112, first.next!!.id)
        assertEquals(2, first.nextSeries!!.manga.id)
        val last = placeIn(issue, 211)!!
        assertNull(last.next)
        assertNull(last.nextSeries)
        assertNull(placeIn(issue, 999))
    }
}
