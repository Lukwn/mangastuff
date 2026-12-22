package com.lukwn.lectormanga.ui.widget

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.util.AttributeSet
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import com.lukwn.lectormanga.R

/** The sections of the app: a bar below on phones, a column on tablets (`orientation`). */
class NavBar @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : LinearLayout(context, attrs) {

    private val density = resources.displayMetrics.density
    private val pill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = context.getColor(R.color.accent_soft) }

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
        setBackgroundColor(context.getColor(R.color.bg_surface))
        val vertical = orientation == VERTICAL
        for ((itemId, icon, label) in ITEMS) {
            val item = TextView(context).apply {
                id = itemId
                setText(label)
                gravity = Gravity.CENTER
                maxLines = 1
                textSize = 11f
                typeface = MEDIUM
                setTextColor(context.getColorStateList(R.color.nav_item))
                compoundDrawableTintList = context.getColorStateList(R.color.nav_icon)
                setCompoundDrawablesRelativeWithIntrinsicBounds(0, icon, 0, 0)
                compoundDrawablePadding = dp(7)
                setPadding(0, dp(10), 0, dp(8))
                setOnClickListener {
                    if (selectedItem == itemId) return@setOnClickListener
                    selectedItem = itemId
                    onSelect?.invoke(itemId)
                }
            }
            addView(
                item,
                if (vertical) {
                    LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(4) }
                } else {
                    LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f)
                },
            )
        }
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val item = findViewById<View>(selectedItem) ?: return
        val centerX = item.left + item.width / 2f
        val top = item.top + dp(6).toFloat()
        val bottom = top + dp(32)
        canvas.drawRoundRect(centerX - dp(28), top, centerX + dp(28), bottom, dp(16).toFloat(), dp(16).toFloat(), pill)
    }

    private fun dp(value: Int): Int = (value * density).toInt()

    private companion object {
        val MEDIUM: Typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        val ITEMS = listOf(
            Triple(R.id.nav_home, R.drawable.ic_home, R.string.nav_home),
            Triple(R.id.nav_library, R.drawable.ic_library, R.string.nav_library),
            Triple(R.id.nav_browse, R.drawable.ic_explore, R.string.nav_browse),
            Triple(R.id.nav_downloads, R.drawable.ic_download, R.string.nav_downloads),
            Triple(R.id.nav_settings, R.drawable.ic_settings, R.string.nav_settings),
        )
    }
}
