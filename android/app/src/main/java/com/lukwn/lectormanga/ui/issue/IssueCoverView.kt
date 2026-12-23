package com.lukwn.lectormanga.ui.issue

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.util.AttributeSet
import android.view.ViewGroup
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.ui.common.obi
import com.lukwn.lectormanga.ui.widget.ArtView
import com.lukwn.lectormanga.ui.widget.TitleFit
import kotlin.math.roundToInt

/**
 * The front page of an issue, at any size: everything in it is measured by its width. Given an exact
 * height it fills it; otherwise it keeps the shape of a magazine.
 */
class IssueCoverView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : ViewGroup(context, attrs) {

    private val art = ArtView(context).apply { maxScreenShare = 10f }
    private val ink = context.getColor(R.color.bg_app)
    private val white = context.getColor(R.color.text_primary)
    private val accent = context.obi()
    private val block = Paint()
    private val letters = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = resources.getFont(R.font.title)
        letterSpacing = -0.012f
    }
    private val small = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    }
    private var fit: TitleFit.Fit? = null
    private val frame: Boolean

    var front: IssueFront? = null
        private set

    init {
        val values = context.obtainStyledAttributes(attrs, R.styleable.IssueCoverView)
        frame = values.getBoolean(R.styleable.IssueCoverView_issueOutline, false)
        values.recycle()
        addView(art)
        setWillNotDraw(false)
    }

    fun show(next: IssueFront) {
        if (next == front) return
        val newArt = next.art != front?.art || front == null
        front = next
        fit = null
        contentDescription = context.getString(R.string.issue_cover_description, next.number, next.title)
        if (newArt) art.show(next.art)
        requestLayout()
        invalidate()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        val height = if (MeasureSpec.getMode(heightMeasureSpec) == MeasureSpec.EXACTLY) {
            MeasureSpec.getSize(heightMeasureSpec)
        } else {
            (width * SHAPE).roundToInt()
        }
        art.measure(
            MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
            MeasureSpec.makeMeasureSpec((height - (width * MASTHEAD).toInt()).coerceAtLeast(0), MeasureSpec.EXACTLY),
        )
        setMeasuredDimension(width, height)
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val top = (width * MASTHEAD).toInt()
        art.layout(0, top, art.measuredWidth, top + art.measuredHeight)
        fit = null
    }

    override fun dispatchDraw(canvas: Canvas) {
        super.dispatchDraw(canvas)
        val front = front ?: return
        val u = width / 100f
        masthead(canvas, u)
        date(canvas, front.date, u)
        strip(canvas, front.rest, u)
        lead(canvas, front.title, u)
        if (frame) {
            val line = 3 * resources.displayMetrics.density
            block.color = ink
            canvas.drawRect(0f, 0f, width.toFloat(), line, block)
            canvas.drawRect(0f, height - line, width.toFloat(), height.toFloat(), block)
            canvas.drawRect(0f, 0f, line, height.toFloat(), block)
            canvas.drawRect(width - line, 0f, width.toFloat(), height.toFloat(), block)
        }
    }

    private fun masthead(canvas: Canvas, u: Float) {
        block.color = accent
        canvas.drawRect(0f, 0f, width.toFloat(), 25 * u, block)
        val name = context.getString(R.string.app_name)
        letters.color = ink
        letters.textSize = 100f
        letters.textSize = 100f * 94.8f * u / letters.measureText(name)
        canvas.drawText(name, 2.6f * u, 20 * u, letters)
    }

    private fun date(canvas: Canvas, text: String, u: Float) {
        small.textSize = 3.1f * u
        val left = width - small.measureText(text) - 4.8f * u
        block.color = ink
        canvas.drawRect(left, 25 * u, width.toFloat(), 31 * u, block)
        small.color = white
        canvas.drawText(text, left + 2.4f * u, 29 * u, small)
    }

    /** The others, only as many as fit whole. */
    private fun strip(canvas: Canvas, rest: List<Pair<String, String>>, u: Float) {
        block.color = ink
        canvas.drawRect(0f, height - STRIP * u, width.toFloat(), height.toFloat(), block)
        letters.textSize = 5.9f * u
        val baseline = height - 3.8f * u
        var left = 4 * u
        for ((title, number) in rest) {
            val name = "$title "
            val nameWidth = letters.measureText(name)
            val end = left + nameWidth + letters.measureText(number)
            if (end > width - 4 * u) break
            letters.color = white
            canvas.drawText(name, left, baseline, letters)
            letters.color = accent
            canvas.drawText(number, left + nameWidth, baseline, letters)
            left = end + 4 * u
        }
    }

    private fun lead(canvas: Canvas, title: String, u: Float) {
        val fit = fit ?: run {
            letters.textSize = MEASURE
            val largest = 11.4f * u
            TitleFit.fit(title, 92 * u, MAX_LINES * TitleFit.LINE_HEIGHT * largest, largest, maxLines = MAX_LINES) {
                letters.measureText(it) / MEASURE
            }.also { fit = it }
        }
        letters.textSize = fit.size
        letters.color = white
        val wide = fit.lines.maxOf(letters::measureText) + 8 * u
        val bottom = height - STRIP * u
        val top = bottom - fit.lines.size * TitleFit.LINE_HEIGHT * fit.size - 5.6f * u
        block.color = ink
        canvas.drawRect(0f, top, wide, bottom, block)
        fit.lines.forEachIndexed { i, line ->
            canvas.drawText(line, 4 * u, top + 2.6f * u + (i * TitleFit.LINE_HEIGHT + ASCENT) * fit.size, letters)
        }
    }

    private companion object {
        /** Height for each unit of width. */
        const val SHAPE = 4.05f / 3f
        const val MASTHEAD = 0.25f
        const val STRIP = 11f
        const val MEASURE = 200f
        const val ASCENT = 0.82f
        const val MAX_LINES = 3
    }
}
