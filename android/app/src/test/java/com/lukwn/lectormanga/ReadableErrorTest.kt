package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.clips.ClipsException
import com.lukwn.lectormanga.data.network.GraphQlException
import com.lukwn.lectormanga.ui.common.readable
import java.io.IOException
import java.io.InterruptedIOException
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import kotlinx.serialization.SerializationException
import org.junit.Assert.assertEquals
import org.junit.Test

class ReadableErrorTest {
    private fun says(expected: String, vararg errors: Throwable) = errors.forEach { assertEquals(expected, it.readable()) }

    @Test
    fun theNetworkIsToldInPlainWords() {
        says(
            "No hay conexión con el servidor.",
            UnknownHostException("Unable to resolve host \"vm\""),
            ConnectException("Failed to connect to /10.0.0.1:8080"),
            IOException("unexpected end of stream on http://vm/..."),
        )
        says("El servidor tarda demasiado en responder.", SocketTimeoutException("timeout"), InterruptedIOException("timeout"))
    }

    @Test
    fun statusCodesBecomeSentences() {
        says("El servidor no permite el acceso. Vuelve a iniciar sesión.", IOException("HTTP 403 al cargar página"))
        says("No se ha encontrado en el servidor.", GraphQlException("Respuesta inválida del servidor (HTTP 404)."))
        says(
            "El servidor ha fallado. Vuelve a probar en unos minutos.",
            GraphQlException("Error del servidor (HTTP 502).", httpCode = 502),
            ClipsException("Error 500 del servidor.", 500),
        )
    }

    @Test
    fun whatIsGoneOrRefusedIsExplained() {
        says(
            "Ya no está en el servidor.",
            GraphQlException(
                "The field at path '/manga' was declared as a non null type, but the code involved in retrieving " +
                    "data has wrongly returned a null value.",
            ),
        )
        says(
            "La fuente responde con un error (403).",
            GraphQlException("HTTP error 403"),
            GraphQlException("java.io.IOException: eu.kanade.tachiyomi.network.HttpException: HTTP error 403"),
        )
    }

    @Test
    fun ourOwnMessagesStayAsTheyAre() {
        for (message in listOf(
            "Sesión expirada. Vuelve a iniciar sesión.",
            "El servidor no está disponible (HTTP 503). Vuelve a probar en unos minutos.",
        )) says(message, GraphQlException(message))
        says("No caben más recortes: quita alguno antes.", ClipsException("No caben más recortes: quita alguno antes.", 507))
        says("Este capítulo no contiene páginas.", IllegalStateException("Este capítulo no contiene páginas."))
    }

    @Test
    fun technicalDetailsAreLeftOut() {
        says("Chapter not found", GraphQlException("Exception while fetching data (/x) : java.lang.NullPointerException: Chapter not found"))
        says("Algo ha fallado.", RuntimeException(), IOException("  "), SerializationException("Unexpected JSON token"))
        says("Primera línea", IOException("Primera línea\n\tat a.b.C"))
    }
}
