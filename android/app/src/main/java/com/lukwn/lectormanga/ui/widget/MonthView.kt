package com.lukwn.lectormanga.ui.widget

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.drawable.Drawable
import android.util.AttributeSet
import android.util.TypedValue
import android.view.MotionEvent
import android.view.ViewGroup
import android.widget.ImageView
import coil.load
import coil.size.Scale
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.ui.common.obi
import com.lukwn.lectormanga.data.network.ChapterManga
import com.lukwn.lectormanga.ui.history.MonthCell
import com.lukwn.lectormanga.ui.history.ReadingMonth
import kotlin.math.roundToInt

/**
 * A month as a page of panels, a week per row. The days without reading are painted here; only
 * the panels, which have a cover and can be tapped, are views.
 */
class MonthView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : ViewGroup(context, attrs) {

    var onDaySelected: ((day: Int, manga: ChapterManga, count: Int) -> Unit)? = null

    /** A stretch of one row that is not a panel; [day] is null outside the days of the month. */
    private class Still(val start: Int, val span: Int, val day: String?)

    private val density = resources.displayMetrics.density
    private val gap = (3 * density).roundToInt()
    private val stills = ArrayList<Still>()
    private val panels = ArrayList<PanelView>()
    /** Cells of the grid taken, seven per row. */
    private var taken = 0
    private var column = 0f
    private var rowHeight = 0

    private val surface = Paint().apply { color = context.getColor(R.color.bg_surface) }
    private val number = dayPaint(context).apply {
        color = context.getColor(R.color.text_muted)
        alpha = QUIET_ALPHA
    }

    init {
        setWillNotDraw(false)
    }

    fun show(month: ReadingMonth, coverUrl: (String?) -> String?, dayName: (Int) -> String) {
        removeAllViews()
        stills.clear()
        panels.clear()
        var at = 0
        for (cell in month.cells) {
            when (cell) {
                is MonthCell.Blank -> {
                    stills += Still(at, cell.span, null)
                    at += cell.span
                }
                is MonthCell.Quiet -> {
                    stills += Still(at, 1, cell.day.toString())
                    at++
                }
                is MonthCell.Panel -> {
                    val panel = PanelView(context, cell, at, FOCUS[cell.repeat % FOCUS.size])
                    val days = cell.counts.indices.joinToString { dayName(cell.day + it) }
                    panel.contentDescription = "$days: ${cell.manga.title}"
                    panel.setOnClickListener { select(panel, panel.tappedIndex()) }
                    panels += panel
                    addView(panel)
                    coverUrl(cell.manga.thumbnailUrl)?.let { url -> panel.load(url) { scale(Scale.FILL) } }
                    at += cell.counts.size
                }
            }
        }
        if (month.rest > 0) stills += Still(at, month.rest, null)
        taken = at + month.rest
        requestLayout()
        invalidate()
        // The last day read is the one shown at first.
        panels.lastOrNull()?.let { select(it, it.cell.counts.lastIndex) }
    }

    private fun select(panel: PanelView, index: Int) {
        panels.forEach { it.selected = if (it === panel) index else -1 }
        onDaySelected?.invoke(panel.cell.day + index, panel.cell.manga, panel.cell.counts[index])
    }

    private fun left(at: Int) = (at % 7 * (column + gap)).roundToInt()

    private fun right(at: Int, span: Int) = (at % 7 * (column + gap) + span * column + (span - 1) * gap).roundToInt()

    private fun top(at: Int) = at / 7 * (rowHeight + gap)

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        column = (width - 6 * gap) / 7f
        val narrow = column < NARROW_DP * density
        rowHeight = (column * if (narrow) 1.5f else 1f).roundToInt()
        number.textSize = sp(context, if (narrow) 24f else 40f)
        for (panel in panels) {
            val span = panel.cell.counts.size
            panel.textSize(number.textSize)
            panel.measure(
                MeasureSpec.makeMeasureSpec(right(panel.start, span) - left(panel.start), MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(rowHeight, MeasureSpec.EXACTLY),
            )
        }
        val rows = taken / 7
        setMeasuredDimension(width, maxOf(rows * (rowHeight + gap) - gap, 0))
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        for (panel in panels) {
            val x = left(panel.start)
            val y = top(panel.start)
            panel.layout(x, y, x + panel.measuredWidth, y + panel.measuredHeight)
        }
    }

    override fun onDraw(canvas: Canvas) {
        val pad = PAD_DP * density
        for (i in stills.indices) {
            val still = stills[i]
            val x = left(still.start).toFloat()
            val y = top(still.start)
            val bottom = (y + rowHeight).toFloat()
            canvas.drawRect(x, y.toFloat(), right(still.start, still.span).toFloat(), bottom, surface)
            still.day?.let { canvas.drawText(it, x + pad, bottom - pad, number) }
        }
    }

    /** The cover of the manga read those days, with their numbers over it. */
    @SuppressLint("AppCompatCustomView", "ViewConstructor")
    private class PanelView(
        context: Context,
        val cell: MonthCell.Panel,
        /** Cell of the grid where it starts. */
        val start: Int,
        /** Which part of a cover taller than the panel is kept: 0 the top, 1 the bottom. */
        private val focus: Float,
    ) : ImageView(context) {

        private val density = resources.displayMetrics.density
        private val gap = (3 * density).roundToInt()
        private val days = Array(cell.counts.size) { (cell.day + it).toString() }
        private val accent = context.obi()
        private val block = Paint()
        private val number = dayPaint(context)
        private val bounds = Rect()
        private var digits = 0f
        private var touchedX = -1f

        /** Position of the highlighted day, or -1. */
        var selected = -1
            set(value) {
                if (field == value) return
                field = value
                invalidate()
            }

        init {
            scaleType = ScaleType.MATRIX
            setBackgroundColor(context.getColor(R.color.bg_elevated))
            isFocusable = true
        }

        fun textSize(size: Float) {
            number.textSize = size
            number.getTextBounds("0", 0, 1, bounds)
            digits = bounds.height().toFloat()
        }

        /** Without a finger (keyboard, screen reader) each click goes to the next day. */
        fun tappedIndex(): Int {
            val x = touchedX
            touchedX = -1f
            if (x < 0 || width == 0) return (selected + 1) % days.size
            return (x / ((width + gap) / days.size.toFloat())).toInt().coerceIn(0, days.lastIndex)
        }

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouchEvent(event: MotionEvent): Boolean {
            if (event.actionMasked == MotionEvent.ACTION_UP) touchedX = event.x
            return super.onTouchEvent(event)
        }

        override fun setImageDrawable(drawable: Drawable?) {
            super.setImageDrawable(drawable)
            crop()
        }

        override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
            super.onSizeChanged(w, h, oldw, oldh)
            crop()
        }

        private fun crop() {
            val image = drawable ?: return
            if (image.intrinsicWidth <= 0 || image.intrinsicHeight <= 0 || width == 0) return
            val scale = maxOf(width / image.intrinsicWidth.toFloat(), height / image.intrinsicHeight.toFloat())
            imageMatrix = imageMatrix.apply {
                setScale(scale, scale)
                postTranslate((width - image.intrinsicWidth * scale) / 2, (height - image.intrinsicHeight * scale) * focus)
            }
        }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            val pad = PAD_DP * density
            val step = (width + gap) / days.size.toFloat()
            val bottom = height.toFloat()
            for (i in days.indices) {
                val x = i * step
                val chosen = i == selected
                block.color = if (chosen) accent else context.getColor(R.color.bg_app)
                number.color = context.getColor(if (chosen) R.color.bg_app else R.color.text_primary)
                canvas.drawRect(x, bottom - digits - pad * 2, x + number.measureText(days[i]) + pad * 2, bottom, block)
                canvas.drawText(days[i], x + pad, bottom - pad, number)
            }
        }
    }

    private companion object {
        /** Narrower columns than this get taller rows. */
        const val NARROW_DP = 72
        const val PAD_DP = 5
        const val QUIET_ALPHA = 140
        /** The part of the cover each new panel of the same manga shows. */
        val FOCUS = floatArrayOf(0.24f, 0.62f, 0.06f, 0.88f)

        fun dayPaint(context: Context) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = context.resources.getFont(R.font.title)
        }

        fun sp(context: Context, value: Float) =
            TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, value, context.resources.displayMetrics)
    }
}
