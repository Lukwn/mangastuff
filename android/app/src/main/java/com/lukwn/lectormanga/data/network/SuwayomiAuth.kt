package com.lukwn.lectormanga.data.network

import java.util.Base64
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

object SuwayomiAuth {
    private val unauthorizedExceptionRegex = Regex("""\bUnauthorizedException\b""", RegexOption.IGNORE_CASE)
    private val unauthorizedWordRegex = Regex("""\bUnauthorized\b""", RegexOption.IGNORE_CASE)
    private val json = Json { ignoreUnknownKeys = true }
    private const val BUILT_IN_ADMIN_ID = 1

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

    class TokenClaims(
        val userId: Int?,
        /** Null on a server without accounts, which does not put them in the token. */
        val roles: List<String>?,
        val permissions: List<String>,
    )

    private fun jwtPayload(token: String): JsonObject? = runCatching {
        val parts = token.split('.')
        if (parts.size < 2 || parts[1].isBlank()) return null
        val payloadBytes = Base64.getUrlDecoder().decode(padBase64(parts[1]))
        json.decodeFromString(JsonObject.serializer(), String(payloadBytes, Charsets.UTF_8))
    }.getOrNull()

    /** Decodes a JWT's `exp` claim in milliseconds, or null if malformed / missing. */
    fun jwtExpiryMs(token: String): Long? =
        runCatching { jwtPayload(token)?.get("exp")?.jsonPrimitive?.longOrNull?.times(1000L) }.getOrNull()

    fun tokenClaims(token: String?): TokenClaims? {
        val payload = token?.let(::jwtPayload) ?: return null
        fun strings(key: String) = (payload[key] as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
        return TokenClaims(
            userId = (payload["sub"] as? JsonPrimitive)?.contentOrNull?.toIntOrNull(),
            roles = strings("roles"),
            permissions = strings("permissions").orEmpty(),
        )
    }

    /** Whether the account may do it; without accounts (or a readable token) everything is allowed. */
    fun can(token: String?, permission: String): Boolean {
        val claims = tokenClaims(token) ?: return true
        val roles = claims.roles ?: return true
        return "ADMIN" in roles || permission in claims.permissions
    }

    /**
     * The built-in administrator (the only account of a server without accounts) keeps its
     * password in the server's settings; the others change it with `setPassword`.
     */
    fun hasSettingsPassword(token: String?): Boolean {
        val claims = tokenClaims(token) ?: return true
        return claims.roles == null || claims.userId == BUILT_IN_ADMIN_ID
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
            .let(::translated)
    }

    /** Suwayomi puts where it failed before its own words. */
    private fun translated(message: String): String = when {
        message == "Forbidden" || message.endsWith(": Forbidden") -> "Tu cuenta no tiene permiso para hacer esto."
        message.endsWith("The old password is incorrect") -> "La contraseña actual no es correcta."
        else -> message
    }

    private fun padBase64(input: String): String {
        val mod = input.length % 4
        return if (mod == 0) input else input + "=".repeat(4 - mod)
    }
}
