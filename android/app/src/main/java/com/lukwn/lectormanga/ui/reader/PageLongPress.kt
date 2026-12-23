package com.lukwn.lectormanga.ui.reader

import android.view.GestureDetector
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup

internal fun View.hasButtonAt(rawX: Int, rawY: Int): Boolean {
    val location = IntArray(2)
    getLocationOnScreen(location)
    val inside = rawX in location[0] until location[0] + width && rawY in location[1] until location[1] + height
    if (visibility != View.VISIBLE || !inside) return false
    return hasOnClickListeners() || (this is ViewGroup && (0 until childCount).any { getChildAt(it).hasButtonAt(rawX, rawY) })
}

/** Long press on a reading view. Once accepted, the gesture is taken away from what is under the finger. */
internal class PageLongPress(
    private val host: View,
    private val isScrolling: () -> Boolean,
    private val accept: (x: Float, y: Float) -> Boolean,
    private val cancelChildren: (MotionEvent) -> Unit,
) {
    private var taken = false
    private var blocked = false

    private val detector = GestureDetector(
        host.context,
        object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent): Boolean = true

            // The second tap of a double tap is held to zoom by dragging.
            override fun onDoubleTap(e: MotionEvent): Boolean {
                blocked = true
                return false
            }

            override fun onLongPress(e: MotionEvent) = longPressed(e)
        },
    )

    /** True if the event belongs to an accepted long press and must go no further. */
    fun onTouch(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                taken = false
                // A touch that stops a scroll is only that.
                blocked = isScrolling()
            }
            MotionEvent.ACTION_POINTER_DOWN -> blocked = true
        }
        if (taken) return true
        detector.onTouchEvent(event)
        return false
    }

    private fun longPressed(down: MotionEvent) {
        if (blocked || host.hasButtonAt(down.rawX.toInt(), down.rawY.toInt()) || !accept(down.x, down.y)) return
        taken = true
        host.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        val cancel = MotionEvent.obtain(down)
        cancel.action = MotionEvent.ACTION_CANCEL
        cancelChildren(cancel)
        cancel.recycle()
    }
}
