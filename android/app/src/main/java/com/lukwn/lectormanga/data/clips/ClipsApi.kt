package com.lukwn.lectormanga.data.clips

import android.util.Base64
import com.lukwn.lectormanga.data.network.SuwayomiHttpClient
import com.lukwn.lectormanga.data.prefs.AppPrefs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.Buffer
import okio.BufferedSink

/** The clippings service, next to Suwayomi on the same server (`clips/` in the repo). */
class ClipsApi(
    private val prefs: AppPrefs,
    private val http: SuwayomiHttpClient,
) {
    private val json = Json { ignoreUnknownKeys = true }

    suspend fun list(): List<Clip> {
        @Serializable
        data class Resp(val clips: List<Clip>)
        return json.decodeFromString(Resp.serializer(), request("") { get() }).clips
    }

    /** Sending an [id] twice creates a single clipping, so a lost answer can be retried. */
    suspend fun create(id: String, clip: Clip, image: ByteArray): Clip {
        val answer = request("") { post(body(id, clip, image)) }
        return json.decodeFromString(Clip.serializer(), answer)
    }

    suspend fun delete(id: String) {
        request("/$id") { delete() }
    }

    suspend fun restore(id: String): Clip =
        json.decodeFromString(Clip.serializer(), request("/$id/restore") { post(ByteArray(0).toRequestBody(JSON)) })

    private suspend fun request(path: String, method: Request.Builder.() -> Unit): String =
        withContext(Dispatchers.IO) {
            val server = prefs.serverUrl
            if (server.isBlank()) throw ClipsException("Configura la URL del servidor.", 0)
            http.ensureFreshAccessToken()
            val request = Request.Builder().url("$server/api/clips$path").apply(method).build()
            http.authServerClient.newCall(request).execute().use { res ->
                if (!res.isSuccessful) {
                    throw ClipsException(ERRORS[res.code] ?: "Error ${res.code} del servidor.", res.code)
                }
                res.body?.string().orEmpty()
            }
        }

    /** Written piece by piece: as strings, the image would be in memory three times over. */
    private fun body(id: String, clip: Clip, image: ByteArray): RequestBody {
        val fields = json.encodeToJsonElement(Clip.serializer(), clip) as JsonObject
        val head = buildJsonObject {
            fields.forEach { (key, value) -> if (key !in SERVER_FIELDS) put(key, value) }
            put("id", id)
        }.toString()
        val buffer = Buffer()
        buffer.writeUtf8(head.dropLast(1)).writeUtf8(",\"image\":\"")
        // A multiple of 3 bytes encodes without padding, so the pieces can be joined.
        for (start in image.indices step CHUNK) {
            buffer.write(Base64.encode(image, start, minOf(CHUNK, image.size - start), Base64.NO_WRAP))
        }
        buffer.writeUtf8("\"}")
        return object : RequestBody() {
            override fun contentType() = JSON
            override fun contentLength() = buffer.size
            override fun writeTo(sink: BufferedSink) {
                // Without consuming it: a renewed token sends it again.
                sink.writeAll(buffer.peek())
            }
        }
    }

    private companion object {
        val JSON = "application/json".toMediaType()
        const val CHUNK = 3 * 16 * 1024
        /** Decided by the server. */
        val SERVER_FIELDS = setOf("createdAt", "imageUrl")

        val ERRORS = mapOf(
            401 to "Hay que volver a iniciar sesión.",
            404 to "Ya no existe.",
            413 to "La imagen es demasiado grande.",
            502 to "El servidor de recortes no responde.",
            507 to "No caben más recortes: quita alguno antes.",
        )
    }
}
