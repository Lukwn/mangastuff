package com.lukwn.lectormanga.ui.reader

import android.annotation.SuppressLint
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.View

/**
 * Calls [onTap] with the x of a tap on [target], counted from the left of [root]. The image view takes
 * its own touches when it is on screen; the page around it (loading, failed, drawn by the plain image
 * view or the end panel) [consumes] the rest, so no tap counts twice.
 */
@SuppressLint("ClickableViewAccessibility")
internal fun attachTapDetector(target: View, root: View, onTap: (Float) -> Unit, consumes: Boolean) {
    val detector = GestureDetector(
        target.context,
        object : GestureDetector.SimpleOnGestureListener() {
            override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                val rootLoc = IntArray(2)
                root.getLocationOnScreen(rootLoc)
                onTap(e.rawX - rootLoc[0])
                return true
            }
        },
    )
    target.setOnTouchListener { _, event ->
        detector.onTouchEvent(event)
        consumes
    }
}
