package com.lukwn.lectormanga.ui.issue

import android.content.Context
import coil.imageLoader
import coil.request.ImageRequest
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.ui.common.coverTone
import java.util.concurrent.ConcurrentHashMap

/** The spine colour of each cover, worked out once while the app lives. */
object IssueTones {
    private val tones = ConcurrentHashMap<String, Int>()

    fun known(art: String?): Int? = art?.let { tones[it] }

    suspend fun of(context: Context, art: String?): Int {
        val fallback = context.getColor(R.color.edge)
        if (art == null) return fallback
        tones[art]?.let { return it }
        val request = ImageRequest.Builder(context).data(art).allowHardware(false).size(40, 60).build()
        val tone = context.imageLoader.execute(request).drawable?.let(::coverTone) ?: return fallback
        tones[art] = tone
        return tone
    }
}
