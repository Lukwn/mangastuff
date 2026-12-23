package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.clips.Area
import com.lukwn.lectormanga.ui.reader.clipping.ClipGestures
import com.lukwn.lectormanga.ui.reader.clipping.ScreenRect
import com.lukwn.lectormanga.ui.reader.clipping.SelectionKind
import com.lukwn.lectormanga.ui.reader.clipping.StageFrame
import com.lukwn.lectormanga.ui.reader.clipping.WHOLE_PAGE
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ClipGesturesTest {
    private val panel = Area(0.1f, 0.1f, 0.8f, 0.4f)

    /** A page of 1000 × 1000 at the origin. */
    private fun gestures() = ClipGestures(slop = 8f, handleReach = 20f, minSize = 24f).also {
        it.frames = listOf(StageFrame(ScreenRect(0f, 0f, 1000f, 1000f), WHOLE_PAGE))
        it.panels = mapOf(0 to listOf(panel))
    }

    private fun ClipGestures.tap(x: Float, y: Float) {
        down(x, y)
        up()
    }

    private fun ClipGestures.drag(fromX: Float, fromY: Float, toX: Float, toY: Float) {
        down(fromX, fromY)
        move(toX, toY)
        up()
    }

    private fun assertArea(expected: Area, actual: Area) {
        assertEquals(expected.x, actual.x, 0.001f)
        assertEquals(expected.y, actual.y, 0.001f)
        assertEquals(expected.width, actual.width, 0.001f)
        assertEquals(expected.height, actual.height, 0.001f)
    }

    @Test
    fun aTapTakesThePanelUnderIt() {
        val gestures = gestures()
        gestures.tap(500f, 900f)
        assertNull(gestures.selection)
        gestures.tap(500f, 300f)
        assertEquals(panel, gestures.selection!!.area)
        assertEquals(SelectionKind.PANEL, gestures.selection!!.kind)
    }

    @Test
    fun draggingDrawsAHandleResizesAndTheInsideMoves() {
        val gestures = gestures()
        gestures.drag(100f, 600f, 500f, 900f)
        assertArea(Area(0.1f, 0.6f, 0.4f, 0.3f), gestures.selection!!.area)
        assertEquals(SelectionKind.OWN, gestures.selection!!.kind)
        // The bottom right corner, from just outside.
        gestures.drag(510f, 910f, 700f, 950f)
        assertArea(Area(0.1f, 0.6f, 0.6f, 0.35f), gestures.selection!!.area)
        gestures.drag(400f, 775f, 500f, 725f)
        assertArea(Area(0.2f, 0.55f, 0.6f, 0.35f), gestures.selection!!.area)
    }

    @Test
    fun aSmallSelectionCanStillBeMovedFromItsMiddle() {
        val gestures = gestures()
        gestures.drag(100f, 600f, 130f, 630f)
        gestures.drag(115f, 615f, 215f, 615f)
        assertArea(Area(0.2f, 0.6f, 0.03f, 0.03f), gestures.selection!!.area)
    }
}
