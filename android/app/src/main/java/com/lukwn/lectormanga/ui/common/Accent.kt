package com.lukwn.lectormanga.ui.common

import android.content.Context
import android.util.TypedValue
import androidx.annotation.ColorRes
import androidx.annotation.StringRes
import androidx.annotation.StyleRes
import com.lukwn.lectormanga.R

/**
 * The colours the accent can be, in the order they are offered (the same as in the web).
 * [overlay] changes `?attr/obi` over the theme, 0 for the one the theme already has; [alias] is the
 * launcher entry of the manifest with the icon of that colour.
 */
enum class Accent(
    val id: String,
    @StringRes val nameRes: Int,
    @ColorRes val colorRes: Int,
    @StyleRes val overlay: Int,
    val alias: String,
) {
    YELLOW("yellow", R.string.accent_yellow, R.color.obi, 0, "MainActivity"),
    ORANGE("orange", R.string.accent_orange, R.color.obi_orange, R.style.Accent_Orange, "MainActivityOrange"),
    RED("red", R.string.accent_red, R.color.obi_red, R.style.Accent_Red, "MainActivityRed"),
    PINK("pink", R.string.accent_pink, R.color.obi_pink, R.style.Accent_Pink, "MainActivityPink"),
    PURPLE("purple", R.string.accent_purple, R.color.obi_purple, R.style.Accent_Purple, "MainActivityPurple"),
    BLUE("blue", R.string.accent_blue, R.color.obi_blue, R.style.Accent_Blue, "MainActivityBlue"),
    TEAL("teal", R.string.accent_teal, R.color.obi_teal, R.style.Accent_Teal, "MainActivityTeal"),
    GREEN("green", R.string.accent_green, R.color.obi_green, R.style.Accent_Green, "MainActivityGreen"),
    ;

    companion object {
        fun fromId(id: String?): Accent = entries.firstOrNull { it.id == id } ?: YELLOW
    }
}

/** The accent colour in the theme of this context; yellow if it has none. */
fun Context.obi(): Int {
    val value = TypedValue()
    return if (theme.resolveAttribute(R.attr.obi, value, true)) value.data else getColor(R.color.obi)
}
