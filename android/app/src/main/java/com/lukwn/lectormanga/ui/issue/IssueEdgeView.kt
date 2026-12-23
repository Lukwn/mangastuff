package com.lukwn.lectormanga.ui.issue

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.util.AttributeSet
import android.view.View
import com.lukwn.lectormanga.R
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** The edge of the magazine: a segment per series, filled up to what is read. */
class IssueEdgeView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : View(context, attrs) {

    private val paint = Paint()
    private val gap = 2 * resources.displayMetrics.density

    var parts: List<EdgePart> = emptyList()
        private set

    fun show(parts: List<EdgePart>, scope: CoroutineScope) {
        this.parts = parts
        invalidate()
        parts.filter { it.read > 0 && IssueTones.known(it.art) == null }.forEach { part ->
            scope.launch {
                IssueTones.of(context, part.art)
                invalidate()
            }
        }
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) = setMeasuredDimension(
        MeasureSpec.getSize(widthMeasureSpec),
        resources.getDimensionPixelSize(R.dimen.issue_edge),
    )

    override fun onDraw(canvas: Canvas) {
        canvas.drawColor(context.getColor(R.color.bg_app))
        if (parts.isEmpty()) return
        val room = width - gap * (parts.size - 1)
        val total = parts.map { it.weight }.sum()
        var left = 0f
        for (part in parts) {
            val wide = room * part.weight / total
            paint.color = context.getColor(R.color.line)
            canvas.drawRect(left, 0f, left + wide, height.toFloat(), paint)
            paint.color = IssueTones.known(part.art) ?: context.getColor(R.color.edge)
            canvas.drawRect(left, 0f, left + wide * part.read, height.toFloat(), paint)
            left += wide + gap
        }
    }
}
