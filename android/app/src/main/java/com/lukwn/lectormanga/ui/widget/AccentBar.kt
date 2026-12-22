package com.lukwn.lectormanga.ui.widget

import android.content.Context
import android.util.AttributeSet
import android.util.TypedValue
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.RadioButton
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.ui.common.Accent

/** The accents as the colour bar of a printer: flat squares touching each other, one of them ticked. */
class AccentBar @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : LinearLayout(context, attrs) {

    private val density = resources.displayMetrics.density

    var onSelect: ((Accent) -> Unit)? = null

    var selected: Accent? = null
        set(value) {
            field = value
            for (i in 0 until childCount) {
                val swatch = getChildAt(i) as ImageView
                swatch.isSelected = swatch.tag == value
                if (swatch.isSelected) swatch.setImageResource(R.drawable.ic_check) else swatch.setImageDrawable(null)
            }
        }

    init {
        val ripple = TypedValue()
        context.theme.resolveAttribute(android.R.attr.selectableItemBackground, ripple, true)
        for (accent in Accent.entries) {
            val swatch = ImageView(context).apply {
                tag = accent
                scaleType = ImageView.ScaleType.CENTER
                setBackgroundColor(context.getColor(accent.colorRes))
                setColorFilter(context.getColor(R.color.bg_app))
                foreground = context.getDrawable(ripple.resourceId)
                contentDescription = context.getString(accent.nameRes)
                isFocusable = true
                setOnClickListener { if (selected != accent) onSelect?.invoke(accent) }
                // Read out as one choice among several.
                accessibilityDelegate = object : View.AccessibilityDelegate() {
                    override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
                        super.onInitializeAccessibilityNodeInfo(host, info)
                        info.className = RadioButton::class.java.name
                        info.isCheckable = true
                        info.isChecked = host.isSelected
                    }
                }
            }
            addView(swatch, LayoutParams(0, (HEIGHT_DP * density).toInt(), 1f))
        }
    }

    /** Across the whole width on a phone; on wide screens the squares stop growing. */
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val widest = (childCount * WIDEST_DP * density).toInt()
        val width = minOf(MeasureSpec.getSize(widthMeasureSpec), widest)
        super.onMeasure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), heightMeasureSpec)
    }

    private companion object {
        const val HEIGHT_DP = 48
        const val WIDEST_DP = 56
    }
}
