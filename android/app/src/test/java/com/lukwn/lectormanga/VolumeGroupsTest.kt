package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.covers.Volume
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.ui.manga.ReadKind
import com.lukwn.lectormanga.ui.manga.VolumeGroup
import com.lukwn.lectormanga.ui.manga.groupByVolume
import com.lukwn.lectormanga.ui.manga.groupCaption
import com.lukwn.lectormanga.ui.manga.groupShortTitle
import com.lukwn.lectormanga.ui.manga.groupTitle
import com.lukwn.lectormanga.ui.manga.namedVolume
import com.lukwn.lectormanga.ui.manga.readTarget
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test

/** The cases of `volume-groups.test.ts`. */
class VolumeGroupsTest {
    private fun list(
        numbers: List<Double>,
        name: (String) -> String = { "Chapter $it" },
        read: (Int) -> Boolean = { false },
    ) = numbers.mapIndexed { index, number ->
        Chapter(
            id = index + 1,
            mangaId = 1,
            name = name(plain(number)),
            chapterNumber = number,
            sourceOrder = index + 1,
            isRead = read(index),
        )
    }

    private fun plain(number: Double) = number.toString().removeSuffix(".0")

    private fun list(vararg numbers: Number) = list(numbers.map { it.toDouble() })

    private fun span(first: Int, last: Int) = (first..last).map { it.toDouble() }

    private fun vol(volume: Int, first: Number? = null, last: Number? = null) = Volume(
        volume = volume.toString(),
        chapters = first?.let { listOf(it.toDouble(), last!!.toDouble()) },
    )

    /** «v1: 1 2 3» for each group. */
    private fun shape(volumes: List<Volume>, chapters: List<Chapter>) =
        groupByVolume(volumes, chapters)?.map { group ->
            "${group.key}: ${group.chapters.joinToString(" ") { plain(it.chapterNumber) }}"
        }

    private fun loose(volume: String?, after: String?, before: String?) = groupTitle(volume, after, before)

    /** Names with «Vol.N» where [volumeOf] gives one. */
    private fun named(volumeOf: (Int) -> Int?): (String) -> String = { number ->
        volumeOf(number.toInt())?.let { "Vol.$it Ch.$number" } ?: "Ch.$number"
    }

    @Test
    fun readsTheVolumeAtTheStartOfAName() {
        assertEquals(7.0, namedVolume("Vol.7 Ch.55 - Title")!!, 0.0)
        assertEquals(7.0, namedVolume("Volume 7 Chapter 55")!!, 0.0)
        assertEquals(7.0, namedVolume("volumen 07")!!, 0.0)
        assertEquals(3.0, namedVolume("Tomo 3")!!, 0.0)
        assertEquals(2.5, namedVolume(" [Vol. 2.5] Extra")!!, 0.0)
        assertEquals(0.0, namedVolume("(Vol 0) Prologue")!!, 0.0)
        assertNull(namedVolume("Vol.TBD Ch.1"))
        assertNull(namedVolume("Volcano 3"))
        assertNull(namedVolume("Ch.55 Vol.7"))
    }

    @Test
    fun namesAreEnoughOnTheirOwn() {
        val chapters = list(span(1, 6), name = named { (it + 2) / 3 })
        assertEquals(listOf("v1: 1 2 3", "v2: 4 5 6"), shape(emptyList(), chapters))
    }

    @Test
    fun namesWinOverTheListedRangesAndDropTheOnesInTheirWay() {
        val chapters = list(span(1, 12), name = named { if (it <= 8) (it + 3) / 4 else null })
        val volumes = listOf(vol(1, 1, 2), vol(2, 3, 9), vol(3, 8, 10), vol(4, 9, 12))
        assertEquals(listOf("v1: 1 2 3 4", "v2: 5 6 7 8", "v4: 9 10 11 12"), shape(volumes, chapters))
    }

    @Test
    fun namesAreNotTrustedWhenFewerThanHalfHaveOne() {
        val chapters = list(span(1, 8), name = named { if (it <= 3) 9 else null })
        assertEquals(listOf("v1: 1 2 3 4", "v2: 5 6 7 8"), shape(listOf(vol(1, 1, 4), vol(2, 5, 8)), chapters))
    }

    @Test
    fun namesAreNotTrustedWhenTheVolumesGoDown() {
        val chapters = list(span(1, 8), name = named { if (it <= 4) 2 else 1 })
        assertNull(shape(emptyList(), chapters))
        assertEquals(listOf("v1: 1 2 3 4", "v2: 5 6 7 8"), shape(listOf(vol(1, 1, 4), vol(2, 5, 8)), chapters))
    }

    @Test
    fun aRangeThatDoesNotStartAfterThePreviousIsDropped() {
        val volumes = listOf(vol(1, 1, 4), vol(2, 1, 8), vol(3, 5, 8))
        assertEquals(listOf("v1: 1 2 3 4", "v3: 5 6 7 8"), shape(volumes, list(span(1, 8))))
    }

    @Test
    fun rangesKeepTheExtrasOfTheLastChapter() {
        val volumes = listOf(vol(1, 1, 8), vol(2, 9, 10.5), vol(3, 10.5, 12))
        assertEquals(
            listOf("v1: 1 8 8.5", "v2: 9 10", "v3: 10.5 11"),
            shape(volumes, list(1, 8, 8.5, 9, 10, 10.5, 11)),
        )
    }

    @Test
    fun aShortTailGoesToTheVolumeBefore() {
        val volumes = listOf(vol(1, 1, 4), vol(2, 7, 10))
        assertEquals(listOf("v1: 1 2 3 4 5 6", "v2: 7 8 9 10"), shape(volumes, list(span(1, 10))))
    }

    @Test
    fun aLongerGapBetweenConsecutiveVolumesIsLoose() {
        val volumes = listOf(vol(1, 1, 4), vol(2, 8, 11))
        assertEquals(listOf("v1: 1 2 3 4", "loose:1:2: 5 6 7", "v2: 8 9 10 11"), shape(volumes, list(span(1, 11))))
    }

    @Test
    fun aGapGoesToTheOnlyVolumeWithoutRangeInBetween() {
        val volumes = listOf(vol(1, 1, 4), vol(2), vol(3, 8, 11))
        assertEquals(listOf("v1: 1 2 3 4", "v2: 5 6 7", "v3: 8 9 10 11"), shape(volumes, list(span(1, 11))))
    }

    @Test
    fun aGapTooShortOrTooLongForThatVolumeIsLoose() {
        val short = listOf(vol(1, 1, 4), vol(2), vol(3, 7, 10))
        assertEquals(listOf("v1: 1 2 3 4", "loose:1:3: 5 6", "v3: 7 8 9 10"), shape(short, list(span(1, 10))))
        val long = listOf(vol(1, 1, 30), vol(2), vol(3, 57, 86))
        assertEquals("loose:1:3: ${(31..56).joinToString(" ")}", shape(long, list(span(1, 86)))!![1])
    }

    @Test
    fun aGapWithSeveralVolumesInBetweenIsLoose() {
        val volumes = listOf(vol(1, 1, 10), vol(2), vol(3), vol(4, 16, 25))
        assertEquals("loose:1:4: 11 12 13 14 15", shape(volumes, list(span(1, 25)))!![1])
    }

    @Test
    fun chaptersBeforeVolume1GoToIt() {
        val volumes = listOf(vol(1, 2, 4), vol(2, 5, 8))
        assertEquals("v1: 0 1 2 3 4", shape(volumes, list(span(0, 8)))!![0])
    }

    @Test
    fun chaptersBeforeAnotherVolumeAndAfterTheLastAreLoose() {
        val volumes = listOf(vol(2, 3, 6), vol(3, 7, 10))
        assertEquals(
            listOf("loose::2: 1 2", "v2: 3 4 5 6", "v3: 7 8 9 10", "loose:3:: 11 12"),
            shape(volumes, list(span(1, 12))),
        )
    }

    @Test
    fun chaptersWithoutNumberGoWithTheOneBeforeOrTheFirstGroup() {
        val chapters = list(-1, 1, 2, 3, -1, 4)
        val volumes = listOf(vol(1, 1, 3), vol(2, 4, 4))
        assertEquals(listOf("v1: -1 1 2 3 -1", "v2: 4"), shape(volumes, chapters))
        assertEquals(5, groupByVolume(volumes, chapters)!![0].total)
    }

    @Test
    fun theViewNeedsTwoVolumesWithChapters() {
        assertNull(groupByVolume(emptyList(), list(span(1, 9))))
        assertNull(groupByVolume(listOf(vol(1, 1, 9), vol(2, 10, 18)), list(span(1, 9))))
        assertNull(groupByVolume(listOf(vol(1, 1, 3), vol(2, 4, 6)), emptyList()))
    }

    @Test
    fun theViewNeedsHalfOfTheNumberedChaptersInVolumes() {
        val volumes = listOf(vol(1, 1, 2), vol(2, 3, 4))
        assertNotNull(groupByVolume(volumes, list(span(1, 8))))
        assertNull(groupByVolume(volumes, list(span(1, 9))))
    }

    @Test
    fun givesUpWhenEachSeasonIsNumberedFrom1() {
        val volumes = listOf(vol(1, 1, 10), vol(2, 11, 20))
        assertNull(groupByVolume(volumes, list(span(1, 20) + span(1, 20))))
    }

    @Test
    fun bearsAFewChaptersOutOfPlace() {
        assertNotNull(groupByVolume(listOf(vol(1, 1, 10), vol(2, 11, 20)), list(span(1, 20) + 2.0)))
    }

    @Test
    fun copiesOfAChapterCountOnceReadIfAnyIs() {
        val chapters = list(listOf(1.0, 1.0, 2.0, 2.0, 3.0, 3.0), read = { it == 1 })
        val first = groupByVolume(listOf(vol(1, 1, 2), vol(2, 3, 3)), chapters)!![0]
        assertEquals(2, first.total)
        assertEquals(1, first.read)
        assertEquals(4, first.chapters.size)
    }

    @Test
    fun returnsTheChaptersOfTheCallerInReadingOrder() {
        val chapters = list(span(1, 4)).map { it.copy(scanlator = "A") }
        val first = groupByVolume(listOf(vol(1, 1, 2), vol(2, 3, 4)), chapters.reversed())!![0]
        assertSame(chapters[0], first.chapters[0])
    }

    @Test
    fun theCallerSaysWhatIsRead() {
        val volumes = listOf(vol(1, 1, 2), vol(2, 3, 4))
        val first = groupByVolume(volumes, list(span(1, 4)), isRead = { it.id == 1 })!![0]
        assertEquals(1, first.read)
    }

    @Test
    fun vagabondEveryVolumeWithItsRange() {
        val volumes = (1..38).map { vol(it, (it - 1) * 8 + 1, if (it == 38) 327 else it * 8) }
        val groups = groupByVolume(volumes, list(span(1, 327)))!!
        assertEquals((1..38).map { it.toString() }, groups.map { it.volume })
        assertEquals(327, groups.sumOf { it.total })
        assertEquals("Capítulos 297 a 327", groupCaption(groups[37]))
    }

    @Test
    fun onePieceALongLooseStretchInTheMiddle() {
        // Volumes 1-7 up to chapter 62, 61-116 from 596 to 1155, nothing known in between.
        val volumes = (1..117).map { n ->
            when {
                n <= 7 -> vol(n, (n - 1) * 9 + 1, n * 9 - if (n == 7) 1 else 0)
                n in 61..116 -> vol(n, 596 + (n - 61) * 10, 605 + (n - 61) * 10)
                else -> vol(n)
            }
        }
        val groups = groupByVolume(volumes, list(span(1, 1200)))!!
        assertEquals(
            (1..7).map { "v$it" } + "loose:7:61" + (61..116).map { "v$it" } + "loose:116:",
            groups.map { it.key },
        )
        assertEquals("Entre el 7 y el 61", groupTitle(groups[7]))
        assertEquals("Capítulos 63 a 595", groupCaption(groups[7]))
        assertEquals("Después del 116", groupTitle(groups.last()))
    }

    @Test
    fun frierenTooLittleIsKnown() {
        val volumes = listOf(vol(1, 1, 2)) + (2..11).map { vol(it) } +
            listOf(vol(12, 108, 117), vol(13, 118, 127), vol(14, 128, 137))
        assertNull(groupByVolume(volumes, list(span(1, 140))))
    }

    @Test
    fun titlesEachGroup() {
        assertEquals("Tomo 7", loose("7", null, null))
        assertEquals("Antes del 12", loose(null, null, "12"))
        fun group(volume: String?, after: String?, before: String?) =
            VolumeGroup("", volume, after, before, emptyList(), 0, 0)
        assertEquals("7.5", groupShortTitle(group("7.5", null, null)))
        assertEquals("Entre 7 y 61", groupShortTitle(group(null, "7", "61")))
        assertEquals("Tras 116", groupShortTitle(group(null, "116", null)))
        assertEquals("Antes de 12", groupShortTitle(group(null, null, "12")))
    }

    @Test
    fun saysWhatAGroupHoldsAndHowMuchIsRead() {
        val chapters = list(55, 56, 63)
        assertEquals("Capítulos 55 a 63", groupCaption(chapters, total = 9, read = 0))
        assertEquals("Capítulos 55 a 63, 3 de 9 leídos", groupCaption(chapters, total = 9, read = 3))
        assertEquals("Capítulo 5, leído", groupCaption(list(5), total = 1, read = 1))
        assertEquals("", groupCaption(list(-1), total = 1, read = 0))
        assertEquals("Leído", groupCaption(list(-1), total = 1, read = 1))
    }

    @Test
    fun theMainButtonStartsContinuesOrRereads() {
        fun first(chapters: List<Chapter>) =
            groupByVolume(listOf(vol(1, 1, 2), vol(2, 3, 3)), chapters)!![0]
        val numbers = listOf(1.0, 1.0, 2.0, 2.0, 3.0)
        fun target(chapters: List<Chapter>) = readTarget(first(chapters)).let { it.chapter.id to it.kind }

        assertEquals(1 to ReadKind.START, target(list(numbers)))
        // A copy of a read chapter is not the next one.
        assertEquals(3 to ReadKind.CONTINUE, target(list(numbers, read = { it == 1 })))
        assertEquals(1 to ReadKind.REREAD, target(list(numbers, read = { it == 1 || it == 2 })))
        assertEquals(
            ReadKind.CONTINUE,
            readTarget(first(list(numbers)), lastPageRead = { 3 }).kind,
        )
    }
}
