package com.lukwn.lectormanga.ui.clips

import android.content.Context
import android.util.AttributeSet
import android.util.TypedValue
import android.widget.LinearLayout
import android.widget.TextView
import com.lukwn.lectormanga.R

/** The two headlines side by side, both as large as lets them fit whole. */
class ClipTabs @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : LinearLayout(context, attrs) {

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val tabs = (0 until childCount).map { getChildAt(it) as TextView }
        var room = MeasureSpec.getSize(widthMeasureSpec) - paddingLeft - paddingRight
        var taken = 0
        for (tab in tabs) {
            val margins = tab.layoutParams as MarginLayoutParams
            room -= margins.leftMargin + margins.rightMargin
            tab.measure(
                MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED),
                MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED),
            )
            taken += tab.measuredWidth
        }
        if (room > 0 && taken > 0) {
            // The width of a text grows with its size, so one measure is enough.
            val current = tabs.first().textSize
            val wanted = minOf(resources.getDimension(R.dimen.clips_tab_size), current * room / taken * 0.98f)
            if (kotlin.math.abs(wanted - current) > 1f) {
                tabs.forEach { it.setTextSize(TypedValue.COMPLEX_UNIT_PX, wanted) }
            }
        }
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }
}
