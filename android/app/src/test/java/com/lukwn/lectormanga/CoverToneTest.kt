package com.lukwn.lectormanga

import com.lukwn.lectormanga.ui.common.INK_CONTRAST
import com.lukwn.lectormanga.ui.common.TEXT_CONTRAST
import com.lukwn.lectormanga.ui.common.contrast
import com.lukwn.lectormanga.ui.common.isLight
import com.lukwn.lectormanga.ui.common.paperOf
import com.lukwn.lectormanga.ui.common.pickTone
import com.lukwn.lectormanga.ui.common.printExposure
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same cases as cover-tone.test.ts. */
class CoverToneTest {
    private fun rgb(r: Int, g: Int, b: Int) = (0xFF shl 24) or (r shl 16) or (g shl 8) or b

    private fun pixels(vararg groups: Pair<Int, Int>) =
        groups.flatMap { (count, colour) -> List(count) { colour } }.toIntArray()

    @Test
    fun prefersAVividColourToALargerPlainOne() {
        assertEquals(rgb(210, 20, 20), pickTone(pixels(60 to rgb(250, 250, 250), 30 to rgb(210, 20, 20))))
    }

    @Test
    fun settlesForAPlainColourWhenThereIsNothingElse() {
        assertEquals(rgb(240, 240, 240), pickTone(pixels(90 to rgb(240, 240, 240), 5 to rgb(20, 20, 20))))
    }

    @Test
    fun tellsApartWhatNeedsDarkLetters() {
        assertTrue(isLight(rgb(255, 210, 31)))
        assertFalse(isLight(rgb(120, 20, 20)))
    }

    private val ground = rgb(11, 11, 11)

    @Test
    fun lightensADarkToneKeepingItsHue() {
        val paper = paperOf(rgb(10, 48, 145))
        assertTrue((paper and 0xFF) > 145)
        assertTrue((paper and 0xFF) > maxOf(paper shr 16 and 0xFF, paper shr 8 and 0xFF))
        assertTrue(contrast(paper, ground) >= INK_CONTRAST)
    }

    @Test
    fun lightensANearBlackOneAndAsMuchAsSmallTextNeeds() {
        for (tone in listOf(rgb(3, 3, 3), rgb(0, 0, 0), rgb(10, 48, 145), rgb(200, 58, 40))) {
            assertTrue(contrast(paperOf(tone), ground) >= INK_CONTRAST)
            assertTrue(contrast(paperOf(tone, TEXT_CONTRAST), ground) >= TEXT_CONTRAST)
        }
    }

    @Test
    fun leavesALightOneAsItIs() {
        assertEquals(rgb(255, 210, 31), paperOf(rgb(255, 210, 31), TEXT_CONTRAST))
    }

    @Test
    fun exposesDarkCoversMoreWithinLimits() {
        assertEquals(1.6f, printExposure(pixels(10 to rgb(10, 10, 10))))
        assertEquals(1f, printExposure(pixels(10 to rgb(250, 250, 250))))
        assertEquals(1.5f, printExposure(pixels(10 to rgb(102, 102, 102))))
    }
}
