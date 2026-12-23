package com.lukwn.lectormanga.data.clips

import android.util.Base64
import com.lukwn.lectormanga.data.network.SuwayomiHttpClient
import com.lukwn.lectormanga.data.prefs.AppPrefs
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.Response
import okio.Buffer
import okio.BufferedSink

/** Requests to the service next to Suwayomi (`/api/clips`), with the session of the account. */
internal class ClipsHttp(
    private val prefs: AppPrefs,
    private val http: SuwayomiHttpClient,
) {
    /** [errors] replaces the text of some status codes. */
    suspend fun request(
        path: String,
        errors: Map<Int, String> = emptyMap(),
        method: Request.Builder.() -> Unit,
    ): String = call(path, errors, method) { it.body?.string().orEmpty() }

    suspend fun download(path: String, dest: File) = call(path, emptyMap(), { get() }) { res ->
        val body = res.body ?: throw ClipsException("Respuesta vacía del servidor.", res.code)
        dest.outputStream().use { body.byteStream().copyTo(it) }
        Unit
    }

    private suspend fun <T> call(
        path: String,
        errors: Map<Int, String>,
        method: Request.Builder.() -> Unit,
        read: (Response) -> T,
    ): T = withContext(Dispatchers.IO) {
        val server = prefs.serverUrl
        if (server.isBlank()) throw ClipsException("Configura la URL del servidor.", 0)
        http.ensureFreshAccessToken()
        val request = Request.Builder().url("$server/api/clips$path").apply(method).build()
        http.authServerClient.newCall(request).execute().use { res ->
            if (!res.isSuccessful) {
                throw ClipsException(errors[res.code] ?: ERRORS[res.code] ?: "Error ${res.code} del servidor.", res.code)
            }
            read(res)
        }
    }

    /**
     * [fields] plus `image` in base64, written piece by piece: as strings, the image would be in
     * memory three times over.
     */
    fun jsonWithImage(fields: JsonObject, image: ByteArray): RequestBody {
        val buffer = Buffer()
        buffer.writeUtf8(fields.toString().dropLast(1)).writeUtf8(",\"image\":\"")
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

    companion object {
        val JSON = "application/json".toMediaType()
        private const val CHUNK = 3 * 16 * 1024

        private val ERRORS = mapOf(
            401 to "Hay que volver a iniciar sesión.",
            404 to "Ya no existe.",
            413 to "La imagen es demasiado grande.",
            502 to "El servidor de recortes no responde.",
            507 to "No caben más recortes: quita alguno antes.",
        )
    }
}
