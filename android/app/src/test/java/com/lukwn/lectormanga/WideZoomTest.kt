package com.lukwn.lectormanga

import com.lukwn.lectormanga.ui.reader.halfPageScale
import com.lukwn.lectormanga.ui.reader.wholeScale
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WideZoomTest {
    @Test
    fun aWidePageOnAPortraitTabletFillsTheHeight() {
        assertEquals(0.8f, wholeScale(1600f, 2560f, 2000f, 1400f), 0.001f)
        assertEquals(1.6f, halfPageScale(1600f, 2560f, 2000f, 1400f, 5f)!!, 0.001f)
    }

    @Test
    fun aTallPageIsLeftWhole() {
        assertNull(halfPageScale(1600f, 2560f, 1000f, 1400f, 5f))
    }

    @Test
    fun inLandscapeThereIsNothingToGain() {
        assertNull(halfPageScale(2560f, 1600f, 2000f, 1400f, 5f))
    }

    @Test
    fun theMaximumScaleIsRespected() {
        assertEquals(1.2f, halfPageScale(1600f, 2560f, 2000f, 1400f, 1.2f)!!, 0.001f)
    }
}
