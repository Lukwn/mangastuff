package com.lukwn.lectormanga.ui.widget

import android.content.Context
import android.util.AttributeSet
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import com.lukwn.lectormanga.R

/** A short message on a white block, with what can be done about it. */
class NoticeBar @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : LinearLayout(context, attrs) {

    private val density = resources.displayMetrics.density
    private val message = TextView(context).apply {
        setTextColor(context.getColor(R.color.bg_app))
        textSize = 14f
        setTypeface(android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL))
    }
    private val action = Button(context, null, 0, R.style.Button_Text).apply {
        setTextColor(context.getColor(R.color.bg_app))
        setBackgroundResource(R.drawable.bg_button_text_dark)
    }
    private val dismiss = Runnable { hide() }

    init {
        orientation = HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setBackgroundColor(context.getColor(R.color.text_primary))
        minimumHeight = (56 * density).toInt()
        val side = resources.getDimensionPixelSize(R.dimen.gutter)
        val block = (8 * density).toInt()
        setPadding(side, block, block, block)
        // Touches do not reach what is under the bar.
        isClickable = true
        accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        addView(message, LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f))
        addView(action, LayoutParams(LayoutParams.WRAP_CONTENT, (44 * density).toInt()))
        visibility = View.GONE
    }

    fun show(text: CharSequence, actionLabel: CharSequence? = null, onAction: (() -> Unit)? = null, autoHide: Boolean) {
        removeCallbacks(dismiss)
        message.text = text
        action.text = actionLabel
        action.visibility = if (actionLabel == null) View.GONE else View.VISIBLE
        action.setOnClickListener {
            hide()
            onAction?.invoke()
        }
        visibility = View.VISIBLE
        if (autoHide) postDelayed(dismiss, DURATION_MS)
    }

    fun hide() {
        removeCallbacks(dismiss)
        visibility = View.GONE
    }

    private companion object {
        const val DURATION_MS = 6000L
    }
}
