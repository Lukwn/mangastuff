package com.lukwn.lectormanga

import com.lukwn.lectormanga.ui.reader.clipping.Pixels
import com.lukwn.lectormanga.ui.reader.clipping.findPanels
import kotlin.math.roundToInt
import org.junit.Assert.assertEquals
import org.junit.Test

/** The cases of `find-panels.test.ts`. */
class FindPanelsTest {
    private fun gray(value: Int) = (0xff shl 24) or (value shl 16) or (value shl 8) or value

    private fun page(paper: Int) = Pixels(IntArray(400 * 600) { gray(paper) }, 400, 600)

    private fun Pixels.fill(x: Int, y: Int, w: Int, h: Int, value: Int) {
        for (row in y until y + h) argb.fill(gray(value), row * width + x, row * width + x + w)
    }

    /** A panel: ink border around a grey drawing. */
    private fun Pixels.panel(x: Int, y: Int, w: Int, h: Int) {
        fill(x, y, w, h, 0)
        fill(x + 4, y + 4, w - 8, h - 8, 140)
    }

    private fun rounded(value: Float) = (value * 50).roundToInt() / 50.0

    private fun corners(pixels: Pixels) = findPanels(pixels)
        .map { listOf(rounded(it.x), rounded(it.y), rounded(it.width), rounded(it.height)) }
        .sortedWith(compareBy<List<Double>> { it[1] }.thenBy { it[0] })

    @Test
    fun `finds the panels the white gutters surround`() {
        val pixels = page(255)
        pixels.panel(20, 20, 360, 260)
        pixels.panel(20, 300, 170, 280)
        pixels.panel(210, 300, 170, 280)
        assertEquals(
            listOf(
                listOf(0.06, 0.04, 0.9, 0.42),
                listOf(0.06, 0.5, 0.42, 0.46),
                listOf(0.52, 0.5, 0.42, 0.46),
            ),
            corners(pixels),
        )
    }

    @Test
    fun `also reads black gutters`() {
        val pixels = page(0)
        pixels.fill(20, 20, 360, 260, 140)
        pixels.fill(20, 300, 360, 280, 140)
        assertEquals(2, findPanels(pixels).size)
    }

    @Test
    fun `splits panels that a thin line separates`() {
        val pixels = page(255)
        pixels.panel(20, 20, 180, 560)
        // Two pixels of paper: too thin for the background to flow in.
        pixels.panel(202, 20, 178, 560)
        assertEquals(2, corners(pixels).size)
    }

    @Test
    fun `takes a page without gutters as a single panel`() {
        for (paper in listOf(255, 140)) assertEquals(listOf(listOf(0.0, 0.0, 1.0, 1.0)), corners(page(paper)))
    }
}
