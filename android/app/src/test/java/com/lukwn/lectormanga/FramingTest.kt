package com.lukwn.lectormanga

import com.lukwn.lectormanga.ui.covers.CENTRED
import com.lukwn.lectormanga.ui.covers.FrameRect
import com.lukwn.lectormanga.ui.covers.FrameSize
import com.lukwn.lectormanga.ui.covers.Framing
import com.lukwn.lectormanga.ui.covers.drag
import com.lukwn.lectormanga.ui.covers.exportSize
import com.lukwn.lectormanga.ui.covers.sourceRect
import com.lukwn.lectormanga.ui.covers.zoomTo
import org.junit.Assert.assertEquals
import org.junit.Test

/** Same cases as web/src/features/covers/framing.test.ts. */
class FramingTest {
    private val wide = FrameSize(3000, 1500)
    private val tall = FrameSize(600, 1800)

    @Test
    fun `covers the frame, centred`() {
        assertEquals(FrameRect(1000.0, 0.0, 1000.0, 1500.0), sourceRect(wide, CENTRED))
        assertEquals(FrameRect(0.0, 450.0, 600.0, 900.0), sourceRect(tall, CENTRED))
    }

    @Test
    fun `zooms within its limits`() {
        assertEquals(FrameRect(1250.0, 375.0, 500.0, 750.0), sourceRect(wide, zoomTo(CENTRED, 2.0)))
        assertEquals(1.0, zoomTo(CENTRED, 0.2).zoom, 0.0)
        assertEquals(3.0, zoomTo(CENTRED, 9.0).zoom, 0.0)
    }

    @Test
    fun `drags the picture without leaving it, and not along an axis that fits`() {
        // The frame is 200 px wide and shows 1000: a pixel of it is five of the picture.
        assertEquals(Framing(1.0, 0.25, 0.5), drag(CENTRED, wide, 100.0, 50.0, 200.0))
        assertEquals(0.0, drag(CENTRED, wide, 10_000.0, 0.0, 200.0).x, 0.0)
        assertEquals(1.0, drag(CENTRED, wide, -10_000.0, 0.0, 200.0).x, 0.0)
    }

    @Test
    fun `keeps up to 1000 x 1500, never enlarging what is framed`() {
        assertEquals(FrameSize(1000, 1500), exportSize(wide, CENTRED))
        assertEquals(FrameSize(1000, 1500), exportSize(FrameSize(4000, 6000), CENTRED))
        assertEquals(FrameSize(600, 900), exportSize(tall, CENTRED))
        assertEquals(FrameSize(200, 300), exportSize(tall, zoomTo(CENTRED, 3.0)))
    }
}
