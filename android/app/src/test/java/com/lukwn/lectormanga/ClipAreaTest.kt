package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.clips.Area
import com.lukwn.lectormanga.ui.reader.clipping.Handle
import com.lukwn.lectormanga.ui.reader.clipping.Point
import com.lukwn.lectormanga.ui.reader.clipping.ScreenRect
import com.lukwn.lectormanga.ui.reader.clipping.Size
import com.lukwn.lectormanga.ui.reader.clipping.SourcePage
import com.lukwn.lectormanga.ui.reader.clipping.WHOLE_PAGE
import com.lukwn.lectormanga.ui.reader.clipping.drawArea
import com.lukwn.lectormanga.ui.reader.clipping.moveArea
import com.lukwn.lectormanga.ui.reader.clipping.panelAt
import com.lukwn.lectormanga.ui.reader.clipping.part
import com.lukwn.lectormanga.ui.reader.clipping.placePages
import com.lukwn.lectormanga.ui.reader.clipping.resizeArea
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test

private fun assertArea(expected: Area, actual: Area) {
    assertEquals(expected.x, actual.x, 0.001f)
    assertEquals(expected.y, actual.y, 0.001f)
    assertEquals(expected.width, actual.width, 0.001f)
    assertEquals(expected.height, actual.height, 0.001f)
}

/** The cases of `clip-area.test.ts`. */
class ClipAreaTest {
    private val min = Size(0.04f, 0.03f)
    private val area = Area(0.2f, 0.2f, 0.4f, 0.4f)

    @Test
    fun `picks the smallest panel under a point`() {
        val big = Area(0f, 0f, 1f, 1f)
        assertSame(area, panelAt(listOf(big, area), Point(0.3f, 0.3f)))
        assertSame(big, panelAt(listOf(big, area), Point(0.9f, 0.9f)))
        assertNull(panelAt(listOf(area), Point(0.9f, 0.9f)))
    }

    @Test
    fun `picks the closest panel from the gutter`() {
        val right = Area(0.63f, 0.2f, 0.3f, 0.4f)
        assertSame(area, panelAt(listOf(area, right), Point(0.605f, 0.3f)))
        assertSame(right, panelAt(listOf(area, right), Point(0.625f, 0.3f)))
        assertNull(panelAt(listOf(area, right), Point(0.4f, 0.7f)))
    }

    @Test
    fun `draws in any direction, inside the page`() {
        assertArea(Area(0f, 0.4f, 0.8f, 0.5f), drawArea(Point(0.8f, 0.9f), Point(-0.5f, 0.4f), min))
    }

    @Test
    fun `keeps a minimum size at the edge`() {
        assertArea(Area(0.96f, 0.97f, 0.04f, 0.03f), drawArea(Point(1f, 1f), Point(1f, 1f), min))
    }

    @Test
    fun `moves without leaving its bounds`() {
        assertArea(Area(0.6f, 0f, 0.4f, 0.4f), moveArea(area, 1f, -1f))
    }

    @Test
    fun `resizes the edges of its handle and does not cross them over`() {
        assertArea(Area(0.2f, 0.2f, 0.7f, 0.5f), resizeArea(area, Handle.SE, Point(0.9f, 0.7f), min))
        assertArea(Area(0.56f, 0.2f, 0.04f, 0.4f), resizeArea(area, Handle.W, Point(0.9f, 0f), min))
    }
}

class StageLayoutTest {
    private class Page(
        override val rect: ScreenRect,
        override val cascade: Boolean,
        override val natural: Size = Size(800f, 1200f),
        override val trim: Area = WHOLE_PAGE,
    ) : SourcePage

    private val viewport = Size(400f, 800f)
    private val stage = ScreenRect(0f, 0f, 400f, 700f)

    private fun place(pages: List<Page>) = placePages(pages, stage, viewport, padding = 16f, sidePadding = 8f)

    @Test
    fun `fits only the most visible page of the cascade`() {
        val pages = listOf(
            Page(ScreenRect(0f, -500f, 400f, 600f), cascade = true),
            Page(ScreenRect(0f, 100f, 400f, 600f), cascade = true),
        )
        val placed = place(pages)
        assertEquals(listOf(pages[1]), placed.map { it.page })
        assertEquals(ScreenRect(8f, 62f, 384f, 576f), placed[0].to)
    }

    @Test
    fun `fits what is shown of trimmed pages, keeping the rect of the whole page`() {
        val trim = Area(0.1f, 0.1f, 0.8f, 0.8f)
        // Two halves that touch: the whole pages would overlap.
        val pages = listOf(-20f, 140f).map {
            Page(ScreenRect(it, 220f, 200f, 300f), cascade = false, trim = trim)
        }
        val placed = place(pages)
        assertEquals(2, placed.size)
        assertEquals(trim, placed[0].bounds)
        assertEquals(trim, placed[0].whole)
        val left = placed[0].to.part(trim)
        val right = placed[1].to.part(trim)
        assertEquals(right.left, left.left + left.width, 0.001f)
        assertEquals(40f, left.left, 0.001f)
        assertEquals(160f, left.width, 0.001f)
    }

    @Test
    fun `keeps both pages of a spread together`() {
        val placed = place(listOf(0f, 200f).map { Page(ScreenRect(it, 250f, 200f, 300f), cascade = false) })
        assertEquals(placed[1].to.left, placed[0].to.left + placed[0].to.width, 0.001f)
    }

    @Test
    fun `leaves a strip where it is and only reads around what is visible`() {
        val strip = Page(ScreenRect(0f, -4000f, 400f, 10000f), cascade = true, natural = Size(800f, 20000f))
        val placed = place(listOf(strip)).single()
        assertEquals(strip.rect, placed.to)
        assertArea(Area(0f, 0.4f, 1f, 0.08f), placed.whole)
        assertArea(Area(0f, 0.36f, 1f, 0.16f), placed.bounds)
    }
}
