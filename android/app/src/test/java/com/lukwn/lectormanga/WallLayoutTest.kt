package com.lukwn.lectormanga

import com.lukwn.lectormanga.ui.clips.layoutWall
import com.lukwn.lectormanga.ui.clips.wallGap
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The cases of `wall-layout.test.ts`. */
class WallLayoutTest {
    private fun layout(width: Float, vararg ratios: Float) = layoutWall(ratios.toList(), width) { it }

    @Test
    fun `keeps proportions and fills the width on every row but the last`() {
        val rows = layout(1200f, 0.7f, 1.5f, 0.6f, 2f, 1f, 0.8f, 1.3f, 0.5f, 1.1f)
        for (row in rows) for (box in row.boxes) assertEquals(box.item, box.width / row.height, 0.0001f)
        for (row in rows.dropLast(1)) {
            val filled = row.boxes.sumOf { it.width.toDouble() } + wallGap(1200f) * (row.boxes.size - 1)
            assertEquals(1200.0, filled, 0.01)
        }
        assertEquals(9, rows.sumOf { it.boxes.size })
    }

    @Test
    fun `does not stretch a lonely last row`() {
        val row = layout(1200f, 0.7f).single()
        assertEquals(1200 * 0.26f * 1.15f, row.height, 0.01f)
        assertTrue(row.boxes.single().width < 1200)
    }

    @Test
    fun `never overflows, even with a very wide clipping`() {
        for (row in layout(360f, 6f, 0.2f, 3f)) {
            val filled = row.boxes.sumOf { it.width.toDouble() } + wallGap(360f) * (row.boxes.size - 1)
            assertTrue(filled <= 360.001)
        }
    }

    @Test
    fun `is empty without width`() {
        assertTrue(layout(0f, 1f).isEmpty())
    }
}
