package com.lukwn.lectormanga.data.storage

import android.content.Context
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request

/** Covers of downloaded mangas, kept in internal storage so they show up offline. */
class CoverStore(
    private val context: Context,
    private val client: OkHttpClient,
    private val resolveUrl: (String?) -> String?,
) {
    /** Path of the saved cover, downloading it if needed. Null if it could not be obtained. */
    suspend fun ensure(mangaId: Int, existingPath: String?, thumbnailUrl: String?): String? = withContext(Dispatchers.IO) {
        existingPath?.takeIf { File(it).exists() }?.let { return@withContext it }
        val url = resolveUrl(thumbnailUrl) ?: return@withContext null
        runCatching {
            val dir = File(context.filesDir, "covers").apply { mkdirs() }
            val dest = File(dir, "$mangaId.jpg")
            client.newCall(Request.Builder().url(url).get().build()).execute().use { res ->
                val bytes = if (res.isSuccessful) res.body?.bytes() else null
                if (bytes == null || bytes.isEmpty()) return@runCatching null
                dest.writeBytes(bytes)
                dest.absolutePath
            }
        }.getOrNull()
    }
}
