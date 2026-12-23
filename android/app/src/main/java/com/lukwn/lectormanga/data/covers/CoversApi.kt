package com.lukwn.lectormanga.data.covers

import com.lukwn.lectormanga.data.clips.ClipsHttp
import java.io.File
import java.net.URLEncoder
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

@Serializable
data class Volume(
    val volume: String,
    /** Every edition, in any order of locales. */
    val covers: List<VolumeCover> = emptyList(),
    /** First and last chapter in it, when known. */
    val chapters: List<Double>? = null,
)

@Serializable
data class VolumeCover(val locale: String, val imageUrl: String)

/** Own covers and volume covers, on the clippings service. */
class CoversApi internal constructor(private val http: ClipsHttp) {
    private val json = Json { ignoreUnknownKeys = true }

    /** Sending an [id] twice creates a single cover. Returns the id of the cover. */
    suspend fun upload(id: String, image: ByteArray): String {
        @Serializable
        data class Resp(val id: String)
        val body = http.jsonWithImage(buildJsonObject { put("id", id) }, image)
        val answer = http.request("/covers", mapOf(507 to "No caben más portadas.")) { post(body) }
        return json.decodeFromString(Resp.serializer(), answer).id
    }

    suspend fun volumes(aniListId: Int, titles: List<String>): List<Volume> {
        @Serializable
        data class Resp(val volumes: List<Volume>)
        val query = titles.joinToString("") { "&title=" + URLEncoder.encode(it, "UTF-8") }
        val answer = http.request("/volumes?anilist=$aniListId$query", mapOf(502 to "MangaDex no responde.")) { get() }
        return json.decodeFromString(Resp.serializer(), answer).volumes
    }

    /** A volume cover, by the `imageUrl` of [VolumeCover] without its `/api/clips`. */
    suspend fun download(path: String, dest: File) = http.download(path, dest)
}
