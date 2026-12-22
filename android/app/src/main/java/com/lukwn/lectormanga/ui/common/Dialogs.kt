package com.lukwn.lectormanga.ui.common

import android.app.AlertDialog
import android.content.Context
import android.view.ViewGroup
import android.widget.EditText
import android.widget.LinearLayout
import com.lukwn.lectormanga.R

object Dialogs {
    /** Platform dialog with the look of the app (alertDialogTheme). */
    fun builder(context: Context) = AlertDialog.Builder(context)

    /** Column with the same margins as the title of a dialog. */
    fun column(context: Context): LinearLayout {
        val density = context.resources.displayMetrics.density
        return LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding((24 * density).toInt(), (12 * density).toInt(), (24 * density).toInt(), (4 * density).toInt())
        }
    }

    fun field(context: Context): EditText = EditText(context, null, 0, R.style.Field).apply {
        val density = resources.displayMetrics.density
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, (48 * density).toInt())
            .apply { bottomMargin = (10 * density).toInt() }
    }
}
