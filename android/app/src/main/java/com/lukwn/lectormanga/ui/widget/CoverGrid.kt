package com.lukwn.lectormanga.ui.widget

import android.content.Context
import android.util.AttributeSet
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.databinding.ItemMangaCardBinding
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.UiMangaCard

/** A few covers in [columns], as part of a row of a list. Its cards are used again. */
class CoverGrid @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : ViewGroup(context, attrs) {

    var columns: Int = 3

    init {
        val values = context.obtainStyledAttributes(attrs, R.styleable.CoverGrid)
        columns = values.getInt(R.styleable.CoverGrid_columns, columns)
        values.recycle()
    }

    fun show(cards: List<UiMangaCard>, onClick: (UiMangaCard) -> Unit) {
        while (childCount < cards.size) {
            val card = ItemMangaCardBinding.inflate(LayoutInflater.from(context), this, false)
            card.root.tag = MangaCardAdapter.VH(card)
            addView(card.root)
        }
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            val card = cards.getOrNull(i)
            child.visibility = if (card == null) View.GONE else View.VISIBLE
            if (card == null) continue
            (child.tag as MangaCardAdapter.VH).bind(card)
            child.setOnClickListener { onClick(card) }
        }
    }

    override fun generateLayoutParams(attrs: AttributeSet?): LayoutParams = MarginLayoutParams(context, attrs)

    private fun shown() = (0 until childCount).map(::getChildAt).filter { it.visibility != View.GONE }

    private fun View.margins() = layoutParams as MarginLayoutParams

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        val cell = width / columns
        val unspecified = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        val height = shown().chunked(columns).sumOf { row ->
            row.maxOf { child ->
                val margins = child.margins()
                val inside = (cell - margins.leftMargin - margins.rightMargin).coerceAtLeast(0)
                child.measure(MeasureSpec.makeMeasureSpec(inside, MeasureSpec.EXACTLY), unspecified)
                child.measuredHeight + margins.topMargin + margins.bottomMargin
            }
        }
        setMeasuredDimension(width, height)
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val cell = (r - l) / columns
        var y = 0
        for (row in shown().chunked(columns)) {
            row.forEachIndexed { i, child ->
                val left = i * cell + child.margins().leftMargin
                val top = y + child.margins().topMargin
                child.layout(left, top, left + child.measuredWidth, top + child.measuredHeight)
            }
            y += row.maxOf { it.measuredHeight + it.margins().topMargin + it.margins().bottomMargin }
        }
    }
}
