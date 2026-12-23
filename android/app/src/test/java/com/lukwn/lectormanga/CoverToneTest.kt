package com.lukwn.lectormanga

import com.lukwn.lectormanga.ui.common.isLight
import com.lukwn.lectormanga.ui.common.pickTone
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
}
