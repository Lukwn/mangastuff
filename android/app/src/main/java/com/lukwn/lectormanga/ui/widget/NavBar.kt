package com.lukwn.lectormanga.ui.widget

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.util.AttributeSet
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import com.lukwn.lectormanga.R

/** The sections of the app, in the letters of the headlines: along the bottom on phones, on top on tablets. */
class NavBar @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : LinearLayout(context, attrs) {

    private val density = resources.displayMetrics.density
    private val onTop = resources.getBoolean(R.bool.nav_on_top)
    private val line = Paint()

    var onSelect: ((Int) -> Unit)? = null

    var selectedItem: Int = View.NO_ID
        set(value) {
            if (field == value) return
            field = value
            for (i in 0 until childCount) getChildAt(i).isSelected = getChildAt(i).id == value
            invalidate()
        }

    init {
        setWillNotDraw(false)
        setBackgroundColor(context.getColor(R.color.bg_app))
        val title = resources.getFont(R.font.title)
        // Five words have to fit in a phone, even with large letters.
        val largest = if (onTop) dp(34) else dp(21)
        val size = minOf(sp(if (onTop) 28f else 20f), largest.toFloat())
        for ((itemId, label) in ITEMS) {
            val item = TextView(context).apply {
                id = itemId
                setText(label)
                gravity = Gravity.CENTER
                maxLines = 1
                typeface = title
                includeFontPadding = false
                setTextSize(TypedValue.COMPLEX_UNIT_PX, size)
                setTextColor(context.getColorStateList(R.color.nav_item))
                if (onTop) setPadding(dp(14), 0, dp(14), 0)
                setOnClickListener {
                    if (selectedItem == itemId) return@setOnClickListener
                    selectedItem = itemId
                    onSelect?.invoke(itemId)
                }
            }
            // On phones what is left over is shared, so that long words have the room they need.
            addView(item, LayoutParams(LayoutParams.WRAP_CONTENT, dp(if (onTop) 60 else 56), if (onTop) 0f else 1f))
        }
        if (onTop) setPadding(dp(4), 0, dp(4), 0)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (!onTop) {
            line.color = context.getColor(R.color.line)
            canvas.drawRect(0f, 0f, width.toFloat(), density, line)
        }
        val item = findViewById<View>(selectedItem) ?: return
        val margin = if (onTop) item.paddingLeft else 0
        val top = if (onTop) item.bottom - dp(4) else 0
        line.color = context.getColor(R.color.text_primary)
        canvas.drawRect(
            (item.left + margin).toFloat(), top.toFloat(),
            (item.right - margin).toFloat(), (top + dp(4)).toFloat(), line,
        )
    }

    private fun sp(value: Float): Float =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, value, resources.displayMetrics)

    private fun dp(value: Int): Int = (value * density).toInt()

    private companion object {
        val ITEMS = listOf(
            R.id.nav_home to R.string.nav_home,
            R.id.nav_library to R.string.nav_library,
            R.id.nav_browse to R.string.nav_browse,
            R.id.nav_downloads to R.string.nav_downloads,
            R.id.nav_settings to R.string.nav_settings,
        )
    }
}
