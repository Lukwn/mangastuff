package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.ui.common.copiesOf
import com.lukwn.lectormanga.ui.common.isCopy
import com.lukwn.lectormanga.ui.common.nextChapter
import com.lukwn.lectormanga.ui.common.previousChapter
import com.lukwn.lectormanga.ui.common.unreadLeft
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The cases of `chapter-copies.test.ts`. */
class ChapterCopiesTest {
    /** «12A 12B 13»: number and group, in reading order. «*» marks a read one. */
    private fun list(spec: String) = spec.split(' ').mapIndexed { index, item ->
        val (number, group, _, read) = Regex("""(-?\d+)([A-Z]?)(\.\d)?(\*?)""").matchEntire(item)!!.destructured
        Chapter(
            id = index + 1,
            mangaId = 1,
            name = item.replace("*", ""),
            chapterNumber = number.toDouble(),
            sourceOrder = index + 1,
            scanlator = group.ifEmpty { null },
            isRead = read == "*",
        )
    }

    private fun List<Chapter>.named(name: String) = first { it.name == name }
    private fun List<Chapter>.next(name: String) = nextChapter(this, named(name))?.name
    private fun List<Chapter>.previous(name: String) = previousChapter(this, named(name))?.name

    @Test
    fun aCopyNeedsANumberAndTwoDifferentGroups() {
        fun at(number: Double, group: String?) = Chapter(1, 1, "", chapterNumber = number, scanlator = group)
        assertTrue(isCopy(at(1.0, "A"), at(1.0, "B")))
        assertFalse(isCopy(at(1.0, "A"), at(1.0, " A ")))
        assertFalse(isCopy(at(1.0, "A"), at(2.0, "B")))
        assertFalse(isCopy(at(1.0, null), at(1.0, "B")))
        assertFalse(isCopy(at(1.0, "  "), at(1.0, "B")))
        assertFalse(isCopy(at(-1.0, "A"), at(-1.0, "B")))
    }

    @Test
    fun nextAndPreviousStayWithTheGroupAndSkipTheCopies() {
        val chapters = list("12A 12B 13A 13B")
        assertEquals("13A", chapters.next("12A"))
        assertEquals("13B", chapters.next("12B"))
        assertEquals("12A", chapters.previous("13A"))
        assertEquals(null, chapters.next("13A"))
        assertEquals(null, chapters.previous("12B"))
    }

    @Test
    fun theyGoThroughThePartsOfAGroup() {
        val chapters = list("12A.1 12B 12A.2 13")
        assertEquals(3, nextChapter(chapters, chapters[0])?.id)
        assertEquals("13", chapters.next("12B"))
    }

    @Test
    fun theyTakeAnotherGroupWhereTheirsHasNone() {
        val chapters = list("12A 12C 13B 13A.1 13A.2 14A")
        assertEquals(4, nextChapter(chapters, chapters.named("12A"))?.id)
        assertEquals("13B", chapters.next("12C"))
        assertEquals(5, previousChapter(chapters, chapters.named("14A"))?.id)
    }

    @Test
    fun theyArePlainNeighboursWithoutGroupsOrNumbers() {
        val chapters = list("1 1 -1A -1B 2")
        assertEquals(2, nextChapter(chapters, chapters[0])?.id)
        assertEquals(4, nextChapter(chapters, chapters[2])?.id)
        assertEquals(4, previousChapter(chapters, chapters[4])?.id)
    }

    @Test
    fun copiesAreTheOnesNextToItOnBothSides() {
        val chapters = list("1B 1A 1C 2A 1D")
        assertEquals(listOf("1B", "1C"), copiesOf(chapters, chapters.named("1A").id).map { it.name })
    }

    @Test
    fun unreadLeftCountsEachChapterOnceWithoutTheCurrentOne() {
        assertEquals(3, unreadLeft(list("12A 12B 13A 13B 13A 14B"), 1))
        assertEquals(2, unreadLeft(list("1A* 2A 2B* 3 3"), 2))
    }

    @Test
    fun aNumberThatComesBackInAnotherSeasonCounts() {
        assertEquals(2, unreadLeft(list("1A 2A 1B"), 1))
    }
}
