package com.lukwn.lectormanga.ui.widget

import android.content.Context
import android.util.AttributeSet
import android.view.View
import android.view.ViewGroup
import android.widget.RadioButton

/**
 * Chips in a row that wraps when it is full (inside a HorizontalScrollView it never is).
 * If they are [RadioButton]s only one is checked at a time.
 */
class FlowGroup @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : ViewGroup(context, attrs) {

    private val gap = (8 * resources.displayMetrics.density).toInt()
    private var checking = false

    var checkedId: Int = View.NO_ID
        private set

    /** Only for what the user chooses, not for [check]. */
    var onChecked: ((Int) -> Unit)? = null

    fun check(id: Int) {
        checking = true
        try {
            findViewById<RadioButton>(id)?.isChecked = true
        } finally {
            checking = false
        }
    }

    /** Nothing checked: then any chip, also the last one, counts as chosen again. */
    fun clearCheck() {
        val previous = checkedId
        checkedId = View.NO_ID
        if (previous != View.NO_ID) findViewById<RadioButton>(previous)?.isChecked = false
    }

    override fun onViewAdded(child: View) {
        super.onViewAdded(child)
        if (child !is RadioButton) return
        // Whoever fills the group says what is checked, also after recreating the screen.
        child.isSaveEnabled = false
        if (child.isChecked) checkedId = child.id
        child.setOnCheckedChangeListener { button, checked ->
            if (!checked || button.id == checkedId) return@setOnCheckedChangeListener
            val previous = checkedId
            checkedId = button.id
            if (previous != View.NO_ID) findViewById<RadioButton>(previous)?.isChecked = false
            if (!checking) onChecked?.invoke(button.id)
        }
    }

    override fun onViewRemoved(child: View) {
        super.onViewRemoved(child)
        if (child.id == checkedId) checkedId = View.NO_ID
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val limit = if (MeasureSpec.getMode(widthMeasureSpec) == MeasureSpec.UNSPECIFIED) {
            Int.MAX_VALUE
        } else {
            MeasureSpec.getSize(widthMeasureSpec)
        }
        measureChildren(widthMeasureSpec, heightMeasureSpec)
        var widest = 0
        val height = place(limit) { child, x, _ -> widest = maxOf(widest, x + child.measuredWidth) }
        setMeasuredDimension(
            resolveSize(widest + paddingRight, widthMeasureSpec),
            resolveSize(height, heightMeasureSpec),
        )
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        place(r - l) { child, x, y -> child.layout(x, y, x + child.measuredWidth, y + child.measuredHeight) }
    }

    /** Position of each child for a given width. Returns the total height. */
    private inline fun place(limit: Int, onChild: (View, Int, Int) -> Unit): Int {
        var x = paddingLeft
        var y = paddingTop
        var rowHeight = 0
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            if (x > paddingLeft && x + child.measuredWidth > limit - paddingRight) {
                x = paddingLeft
                y += rowHeight + gap
                rowHeight = 0
            }
            onChild(child, x, y)
            x += child.measuredWidth + gap
            rowHeight = maxOf(rowHeight, child.measuredHeight)
        }
        return y + rowHeight + paddingBottom
    }
}
