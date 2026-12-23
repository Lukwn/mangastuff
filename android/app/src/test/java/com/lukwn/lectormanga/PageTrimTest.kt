package com.lukwn.lectormanga

import com.lukwn.lectormanga.ui.reader.Insets
import com.lukwn.lectormanga.ui.reader.NO_TRIM
import com.lukwn.lectormanga.ui.reader.clipping.Pixels
import com.lukwn.lectormanga.ui.reader.findMargins
import com.lukwn.lectormanga.ui.reader.pairMargins
import org.junit.Assert.assertEquals
import org.junit.Test

/** The cases of `page-trim.test.ts`. */
class PageTrimTest {
    private val white = 0xFFFFFFFF.toInt()
    private val black = 0xFF000000.toInt()
    private val width = 400
    private val height = 600

    /** A page of [paper] with rectangles (left, top, right, bottom) of [ink] on it. */
    private class Page(val width: Int, val height: Int, paper: Int) {
        val argb = IntArray(width * height) { paper }
        fun fill(left: Int, top: Int, right: Int, bottom: Int, ink: Int) {
            for (y in top until bottom) for (x in left until right) argb[y * width + x] = ink
        }
        fun margins() = findMargins(Pixels(argb, width, height))
    }

    private fun page(paper: Int = white) = Page(width, height, paper)

    private fun assertInsets(expected: Insets, actual: Insets) {
        assertEquals("top", expected.top, actual.top, 0.0001f)
        assertEquals("right", expected.right, actual.right, 0.0001f)
        assertEquals("bottom", expected.bottom, actual.bottom, 0.0001f)
        assertEquals("left", expected.left, actual.left, 0.0001f)
    }

    /** 10 % of paper on every side, less the hair that is left. */
    private val tenth = Insets(0.094f, 0.094f, 0.094f, 0.094f)

    @Test
    fun `white paper around the drawing is cut`() {
        assertInsets(tenth, page().apply { fill(40, 60, 360, 540, black) }.margins())
    }

    @Test
    fun `black paper too`() {
        assertInsets(tenth, page(black).apply { fill(40, 60, 360, 540, white) }.margins())
    }

    @Test
    fun `a drawing to the edges is left alone`() {
        assertEquals(NO_TRIM, page().apply { fill(0, 0, 400, 600, 0xFF808080.toInt()) }.margins())
    }

    @Test
    fun `a nearly empty page is not trimmed`() {
        assertEquals(NO_TRIM, page().apply { fill(180, 280, 220, 320, black) }.margins())
        assertEquals(NO_TRIM, page().margins())
    }

    @Test
    fun `no side loses more than the cap`() {
        assertInsets(Insets(0.15f, 0.15f, 0.15f, 0.15f), page().apply { fill(88, 132, 312, 468, black) }.margins())
    }

    @Test
    fun `strong ink in the margin is not cut`() {
        val margins = page().apply {
            fill(40, 60, 360, 540, black)
            // A page number.
            fill(198, 570, 199, 571, black)
        }.margins()
        // 29 lines under it: 29 / 600 less the hair.
        assertInsets(Insets(0.094f, 0.094f, 29f / 600 - 0.006f, 0.094f), margins)
    }

    @Test
    fun `specks of the scan are tolerated`() {
        val speck = 0xFFC8C8C8.toInt()
        val margins = page().apply {
            fill(40, 60, 360, 540, black)
            fill(100, 20, 101, 21, speck)
            fill(20, 100, 21, 102, speck)
        }.margins()
        assertInsets(tenth, margins)
    }

    @Test
    fun `both pages of a spread are cut alike`() {
        val (left, right) = pairMargins(Insets(0.1f, 0.02f, 0.05f, 0.12f), Insets(0.06f, 0.09f, 0.08f, 0.04f))
        assertInsets(Insets(0.06f, 0.02f, 0.05f, 0.09f), left)
        assertInsets(Insets(0.06f, 0.09f, 0.05f, 0.02f), right)
    }
}
