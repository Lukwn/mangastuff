package com.lukwn.lectormanga.ui.common

import com.lukwn.lectormanga.data.clips.ClipsException
import com.lukwn.lectormanga.data.network.GraphQlException
import java.io.InterruptedIOException
import java.net.SocketException
import java.net.UnknownHostException
import javax.net.ssl.SSLException
import kotlinx.serialization.SerializationException

private const val NO_CONNECTION = "No hay conexión con el servidor."
private const val UNKNOWN = "Algo ha fallado."

/** Ours, when all there is to tell is the status code. */
private val BARE_STATUS = Regex(
    """^(?:Respuesta inválida del servidor \(HTTP (\d{3})\)|Error del servidor \(HTTP (\d{3})\)|HTTP (\d{3})\b|Error (\d{3}) del servidor)""",
)
/** What Java and Suwayomi put before their own words. */
private val TECHNICAL_PREFIX = Regex("""^(?:Exception while fetching data \([^)]*\)\s*:\s*|(?:[\w$]+\.)+[\w$]*(?:Exception|Error):?\s*)+""")

/** What went wrong, for the reader: in Spanish, short and without technical details. */
fun Throwable.readable(): String {
    when {
        // OkHttp's call timeout is a plain InterruptedIOException, as is a socket one.
        this is InterruptedIOException -> return "El servidor tarda demasiado en responder."
        this is UnknownHostException || this is SocketException -> return NO_CONNECTION
        this is SSLException -> return "No se ha podido abrir una conexión segura con el servidor."
        this is SerializationException -> return UNKNOWN
    }
    val line = message?.lineSequence()?.map { it.trim() }?.firstOrNull { it.isNotEmpty() } ?: return UNKNOWN
    if (line.startsWith("unexpected end of stream") || line.startsWith("Failed to connect")) return NO_CONNECTION
    val status = BARE_STATUS.find(line)?.groupValues?.drop(1)?.firstOrNull { it.isNotEmpty() }?.toInt()
    if (status != null) return statusSentence(status)
    if (this is GraphQlException || this is ClipsException) {
        return line.replace(TECHNICAL_PREFIX, "").ifEmpty { UNKNOWN }
    }
    return line.replace(TECHNICAL_PREFIX, "").takeIf { text -> text.any { it.isLetter() } } ?: UNKNOWN
}

private fun statusSentence(status: Int): String = when {
    status == 401 || status == 403 -> "El servidor no permite el acceso. Vuelve a iniciar sesión."
    status == 404 -> "No se ha encontrado en el servidor."
    status >= 500 -> "El servidor ha fallado. Vuelve a probar en unos minutos."
    else -> "El servidor ha rechazado la petición."
}
