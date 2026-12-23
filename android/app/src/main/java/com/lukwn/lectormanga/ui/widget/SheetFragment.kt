package com.lukwn.lectormanga.ui.widget

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.Configuration
import android.os.Bundle
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.fragment.app.DialogFragment
import com.lukwn.lectormanga.R
import kotlin.math.abs

/** A panel that comes from the bottom and closes by dragging it down, tapping outside or going back. */
abstract class SheetFragment : DialogFragment() {

    /** Must be able to scroll by itself: the sheet is never taller than most of the screen. */
    protected abstract fun onCreateContent(inflater: LayoutInflater, parent: ViewGroup): View

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setStyle(STYLE_NO_TITLE, R.style.Theme_LectorManga_Sheet)
    }

    final override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        val sheet = SheetLayout(inflater.context) { if (isAdded) dismissAllowingStateLoss() }
        sheet.addView(onCreateContent(inflater, sheet))
        return sheet
    }

    override fun onStart() {
        super.onStart()
        fitWindow()
    }

    /** The reader turns without being created again, so its sheets have to follow. */
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        fitWindow()
    }

    private fun fitWindow() {
        val window = dialog?.window ?: return
        val maxWidth = (MAX_WIDTH_DP * resources.displayMetrics.density).toInt()
        val full = resources.displayMetrics.widthPixels <= maxWidth
        window.setGravity(Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL)
        window.setLayout(
            if (full) WindowManager.LayoutParams.MATCH_PARENT else maxWidth,
            WindowManager.LayoutParams.WRAP_CONTENT,
        )
    }

    private companion object {
        const val MAX_WIDTH_DP = 600
    }
}

@SuppressLint("ViewConstructor")
private class SheetLayout(context: Context, private val onClose: () -> Unit) : FrameLayout(context) {
    private val slop = ViewConfiguration.get(context).scaledTouchSlop
    private var downX = 0f
    private var downY = 0f

    init {
        setBackgroundResource(R.drawable.bg_sheet)
        // The line along its top edge.
        setPadding(0, (3 * resources.displayMetrics.density).toInt(), 0, 0)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val limit = (resources.displayMetrics.heightPixels * MAX_HEIGHT).toInt()
        val available = if (MeasureSpec.getMode(heightMeasureSpec) == MeasureSpec.UNSPECIFIED) {
            limit
        } else {
            minOf(limit, MeasureSpec.getSize(heightMeasureSpec))
        }
        super.onMeasure(widthMeasureSpec, MeasureSpec.makeMeasureSpec(available, MeasureSpec.AT_MOST))
    }

    override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downX = event.rawX
                downY = event.rawY
            }
            MotionEvent.ACTION_MOVE -> {
                val dy = event.rawY - downY
                val atTop = getChildAt(0)?.canScrollVertically(-1) != true
                if (atTop && dy > slop && dy > abs(event.rawX - downX)) {
                    downY = event.rawY
                    return true
                }
            }
        }
        return false
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_MOVE -> translationY = (event.rawY - downY).coerceAtLeast(0f)
            MotionEvent.ACTION_UP -> if (translationY > height * CLOSE_AT) onClose() else settle()
            MotionEvent.ACTION_CANCEL -> settle()
        }
        return true
    }

    private fun settle() {
        animate().translationY(0f).setDuration(150).start()
    }

    private companion object {
        const val MAX_HEIGHT = 0.88f
        const val CLOSE_AT = 0.25f
    }
}
