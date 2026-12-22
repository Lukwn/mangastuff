package com.lukwn.lectormanga.data.storage

import com.lukwn.lectormanga.data.network.MangaDetail
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/**
 * Identity of a downloaded chapter, stored inside its own `.cbz` as [ENTRY_NAME]. The app's
 * database is deleted when it is uninstalled; with this the files can be recognised again,
 * even offline. Other readers ignore the entry (it is not an image).
 */
@Serializable
data class CbzMetadata(
    val version: Int = 1,
    val manga: CbzManga,
    val chapter: CbzChapter,
) {
    fun encode(): ByteArray = json.encodeToString(this).toByteArray(Charsets.UTF_8)

    companion object {
        const val ENTRY_NAME = "lector-manga.json"
        private val json = Json {
            ignoreUnknownKeys = true
            encodeDefaults = true
        }

        fun decode(bytes: ByteArray): CbzMetadata? =
            runCatching { json.decodeFromString<CbzMetadata>(String(bytes, Charsets.UTF_8)) }.getOrNull()
    }
}

@Serializable
data class CbzManga(
    val id: Int,
    val title: String,
    val thumbnailUrl: String? = null,
    val sourceId: String = "",
    val sourceName: String? = null,
    val author: String? = null,
    val artist: String? = null,
    val status: String? = null,
    val description: String? = null,
    val genres: List<String> = emptyList(),
    val inLibrary: Boolean = false,
) {
    companion object {
        fun from(detail: MangaDetail) = CbzManga(
            id = detail.id,
            title = detail.title,
            thumbnailUrl = detail.thumbnailUrl,
            sourceId = detail.sourceId,
            sourceName = detail.source?.displayName,
            author = detail.author,
            artist = detail.artist,
            status = detail.status,
            description = detail.description,
            genres = detail.genre,
            inLibrary = detail.inLibrary,
        )
    }
}

@Serializable
data class CbzChapter(
    val id: Int,
    val name: String,
    val chapterNumber: Double = -1.0,
    val sourceOrder: Int = 0,
    val scanlator: String? = null,
    val uploadDateMs: Long = 0L,
)
