package com.lukwn.lectormanga

import com.lukwn.lectormanga.ui.common.ChapterLabel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The same cases as `chapter-label.test.ts` in the web. */
class ChapterLabelTest {
    @Test
    fun numberDropsTheNoiseOfTheDecimals() {
        assertEquals("59", ChapterLabel.number(59.0))
        assertEquals("12.3", ChapterLabel.number(12.300000190734863))
        assertNull(ChapterLabel.number(-1.0))
    }

    @Test
    fun titleIsWhatTheNameSaysBesidesTheNumber() {
        assertEquals("", ChapterLabel.title("Chapter 59", 59.0))
        assertEquals("", ChapterLabel.title("Capítulo 59", 59.0))
        assertEquals("", ChapterLabel.title("CAPÍTULO 59", 59.0))
        assertEquals("The duel", ChapterLabel.title("Vol.7 Ch.59: The duel", 59.0))
        assertEquals("Extra", ChapterLabel.title("Ch.012.5 - Extra", 12.5))
        assertEquals("El duelo", ChapterLabel.title("59. El duelo", 59.0))
        assertEquals("", ChapterLabel.title("Episode 3", 3.0))
    }

    @Test
    fun titleKeepsNamesWhoseNumberIsAnotherOneOrPartOfAWord() {
        assertEquals("100 days before", ChapterLabel.title("100 days before", 3.0))
        assertEquals("3rd anniversary", ChapterLabel.title("3rd anniversary", 3.0))
        assertEquals("Prólogo", ChapterLabel.title("Prólogo", -1.0))
    }

    @Test
    fun referenceUsesTheNumberWhenThereIsOne() {
        assertEquals("el 8", ChapterLabel.reference("Chapter 8", 8.0))
        assertEquals("Epílogo", ChapterLabel.reference("Epílogo", -1.0))
    }
}
