package com.lukwn.lectormanga.data.clips

import com.lukwn.lectormanga.data.network.SuwayomiHttpClient
import com.lukwn.lectormanga.data.prefs.AppPrefs
import java.io.File
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.encodeToJsonElement
import okhttp3.RequestBody.Companion.toRequestBody

/** The clippings service, next to Suwayomi on the same server (`clips/` in the repo). */
class ClipsApi(
    prefs: AppPrefs,
    http: SuwayomiHttpClient,
) {
    private val client = ClipsHttp(prefs, http)
    private val json = Json { ignoreUnknownKeys = true }

    suspend fun list(): List<Clip> {
        @Serializable
        data class Resp(val clips: List<Clip>)
        return json.decodeFromString(Resp.serializer(), client.request("") { get() }).clips
    }

    /** Sending an [id] twice creates a single clipping, so a lost answer can be retried. */
    suspend fun create(id: String, clip: Clip, image: ByteArray): Clip {
        val fields = json.encodeToJsonElement(Clip.serializer(), clip) as JsonObject
        val body = client.jsonWithImage(
            JsonObject(fields.filterKeys { it !in SERVER_FIELDS } + ("id" to JsonPrimitive(id))),
            image,
        )
        return json.decodeFromString(Clip.serializer(), client.request("") { post(body) })
    }

    /** The stored image of a clipping, as it is. */
    suspend fun download(id: String, dest: File) = client.download("/$id/image", dest)

    suspend fun delete(id: String) {
        client.request("/$id") { delete() }
    }

    suspend fun restore(id: String): Clip = json.decodeFromString(
        Clip.serializer(),
        client.request("/$id/restore") { post(ByteArray(0).toRequestBody(ClipsHttp.JSON)) },
    )

    private companion object {
        /** Decided by the server. */
        val SERVER_FIELDS = setOf("createdAt", "imageUrl")
    }
}
