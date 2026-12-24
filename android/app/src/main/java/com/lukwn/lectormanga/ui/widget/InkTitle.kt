package com.lukwn.lectormanga.ui.widget

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.util.AttributeSet
import android.view.View
import com.lukwn.lectormanga.R
import kotlin.math.ceil

/**
 * Headline that cuts into the illustration behind it: each line is a block of page that starts at
 * the edge of the screen. Its text begins after the start padding. With `titleFlat` it is only
 * ink, on a page of colour.
 */
class InkTitle @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : View(context, attrs) {

    var maxTextSize = Float.MAX_VALUE
        set(value) {
            if (field == value) return
            field = value
            fit = null
            requestLayout()
        }
    var maxHeight = Float.MAX_VALUE
        set(value) {
            if (field == value) return
            field = value
            fit = null
            requestLayout()
        }
    private val block = Paint().apply { color = context.getColor(R.color.bg_app) }
    private val letters = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        color = context.getColor(R.color.text_primary)
        typeface = resources.getFont(R.font.title)
        letterSpacing = -0.012f
    }
    private var flat = false
    private var fit: TitleFit.Fit? = null
    private var fitWidth = 0

    var text: String = ""
        set(value) {
            if (field == value) return
            field = value
            // Painted, so it has to be said some other way.
            contentDescription = value
            fit = null
            requestLayout()
            invalidate()
        }

    init {
        val values = context.obtainStyledAttributes(attrs, R.styleable.InkTitle)
        maxTextSize = values.getDimension(R.styleable.InkTitle_titleMaxSize, Float.MAX_VALUE)
        maxHeight = values.getDimension(R.styleable.InkTitle_titleMaxHeight, Float.MAX_VALUE)
        flat = values.getBoolean(R.styleable.InkTitle_titleFlat, false)
        if (flat) letters.color = context.getColor(R.color.bg_app)
        values.recycle()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        if (text.isBlank() || width <= paddingStart) return setMeasuredDimension(width, 0)
        if (fit == null || fitWidth != width) {
            fitWidth = width
            letters.textSize = MEASURE_SIZE
            fit = TitleFit.fit(text, (width - paddingStart).toFloat(), maxHeight, maxTextSize) {
                letters.measureText(it) / MEASURE_SIZE
            }
        }
        val fit = fit ?: return
        val height = (fit.lines.size * TitleFit.LINE_HEIGHT + 2 * AROUND) * fit.size
        setMeasuredDimension(width, ceil(height).toInt())
    }

    override fun onDraw(canvas: Canvas) {
        val fit = fit ?: return
        letters.textSize = fit.size
        // All the blocks first: otherwise each line would cover the tails of the one above.
        if (!flat) fit.lines.forEachIndexed { i, line ->
            val top = i * TitleFit.LINE_HEIGHT * fit.size
            val end = paddingStart + letters.measureText(line) + TitleFit.END * fit.size
            canvas.drawRect(0f, top, end, top + (TitleFit.LINE_HEIGHT + 2 * AROUND) * fit.size, block)
        }
        fit.lines.forEachIndexed { i, line ->
            canvas.drawText(line, paddingStart.toFloat(), (i * TitleFit.LINE_HEIGHT + ASCENT) * fit.size, letters)
        }
    }

    private companion object {
        /** Large, so that the measures are not rounded. */
        const val MEASURE_SIZE = 200f

        /** What a block sticks out of its line, above and below, and where the letters rest in it. */
        const val AROUND = 0.16f
        const val ASCENT = 0.9f
    }
}
