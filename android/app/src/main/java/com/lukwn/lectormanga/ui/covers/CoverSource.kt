package com.lukwn.lectormanga.ui.covers

import android.os.Bundle
import com.lukwn.lectormanga.data.clips.Clip
import java.io.File

// Mirror of web/src/features/covers/cover-source.ts.

/** A picture a cover can be framed from. Paths are those of the service. */
data class CoverSource(
    val key: String,
    /** A smaller version to show while [full] arrives. */
    val preview: String?,
    val full: String,
    /** A clipping still only on this device. */
    val file: File? = null,
) {
    fun save(state: Bundle) {
        state.putString(KEY, key)
        state.putString(PREVIEW, preview)
        state.putString(FULL, full)
        state.putString(FILE, file?.path)
    }

    companion object {
        private const val KEY = "source_key"
        private const val PREVIEW = "source_preview"
        private const val FULL = "source_full"
        private const val FILE = "source_file"

        fun restore(state: Bundle): CoverSource? {
            return CoverSource(
                key = state.getString(KEY) ?: return null,
                preview = state.getString(PREVIEW),
                full = state.getString(FULL) ?: return null,
                file = state.getString(FILE)?.let(::File),
            )
        }

        fun volume(imageUrl: String) = CoverSource(key = imageUrl, preview = "$imageUrl?size=512", full = imageUrl)

        fun clip(clip: Clip) = CoverSource(
            key = "clip:${clip.id}",
            preview = null,
            full = clip.imageUrl ?: "/api/clips/${clip.id}/image",
            file = clip.pendingFile,
        )
    }
}
