package com.lukwn.lectormanga.data.network

import java.util.Base64
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

object SuwayomiAuth {
    private val unauthorizedExceptionRegex = Regex("""\bUnauthorizedException\b""", RegexOption.IGNORE_CASE)
    private val unauthorizedWordRegex = Regex("""\bUnauthorized\b""", RegexOption.IGNORE_CASE)
    private val json = Json { ignoreUnknownKeys = true }

    /**
     * Suwayomi returns HTTP 200 with a GraphQL `UnauthorizedException` instead of HTTP 401
     * when an authenticated field is queried without a valid JWT under `UI_LOGIN`.
     */
    fun isUnauthorizedGraphQLErrors(messages: List<String>): Boolean {
        if (messages.isEmpty()) return false
        return messages.any { message ->
            if (unauthorizedExceptionRegex.containsMatchIn(message)) return@any true
            val firstLine = message.lineSequence().firstOrNull().orEmpty()
            unauthorizedWordRegex.containsMatchIn(firstLine)
        }
    }

    /** Decodes a JWT's `exp` claim in milliseconds, or null if malformed / missing. */
    fun jwtExpiryMs(token: String): Long? {
        return runCatching {
            val parts = token.split('.')
            if (parts.size < 2 || parts[1].isBlank()) return null
            val payloadBytes = Base64.getUrlDecoder().decode(padBase64(parts[1]))
            val payload = json.decodeFromString(JsonObject.serializer(), String(payloadBytes, Charsets.UTF_8))
            val exp = payload["exp"]?.jsonPrimitive?.longOrNull ?: return null
            exp * 1000L
        }.getOrNull()
    }

    fun isTokenStale(token: String?, skewMs: Long = 60_000L, nowMs: Long = System.currentTimeMillis()): Boolean {
        if (token.isNullOrBlank()) return true
        val expiry = jwtExpiryMs(token) ?: return false
        return expiry <= nowMs + skewMs
    }

    /**
     * Whether a request goes to the user's own server. The session token must never be sent
     * anywhere else: the image loader also fetches covers from third parties (AniList).
     */
    fun isServerUrl(url: HttpUrl, serverUrl: String): Boolean {
        val server = serverUrl.toHttpUrlOrNull() ?: return false
        return url.scheme == server.scheme && url.host == server.host && url.port == server.port
    }

    fun conciseErrorMessage(raw: String): String {
        val firstLine = raw.lineSequence().map { it.trim() }.firstOrNull { it.isNotEmpty() } ?: raw
        return firstLine
            .removePrefix("java.lang.Exception:")
            .removePrefix("java.lang.IllegalArgumentException:")
            .removePrefix("java.lang.RuntimeException:")
            .trim()
            .ifEmpty { "Error del servidor" }
    }

    private fun padBase64(input: String): String {
        val mod = input.length % 4
        return if (mod == 0) input else input + "=".repeat(4 - mod)
    }
}
