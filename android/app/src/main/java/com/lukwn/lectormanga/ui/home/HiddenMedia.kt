package com.lukwn.lectormanga.ui.home

import android.content.Context
import android.widget.Toast
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.ui.common.readable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

object HiddenMedia {
    /** Outlives the screen: closing the sheet right after tapping must not lose the change. */
    fun set(context: Context, mediaId: Int, title: String, hide: Boolean) {
        val app = context.applicationContext as LectorMangaApp
        app.container.appScope.launch {
            try {
                app.container.recommendations.setHidden(mediaId, title, hide)
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    Toast.makeText(app, app.getString(R.string.home_hidden_failed, e.readable()), Toast.LENGTH_LONG).show()
                }
            }
        }
    }
}
