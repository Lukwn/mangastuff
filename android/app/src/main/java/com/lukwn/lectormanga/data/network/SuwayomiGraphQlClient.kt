package com.lukwn.lectormanga.data.network

import com.lukwn.lectormanga.data.prefs.AppPrefs
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

class GraphQlException(
    message: String,
    val isUnauthorized: Boolean = false,
    /** Set when the answer was not a usable GraphQL response. */
    val httpCode: Int? = null,
) : IOException(message)

class SuwayomiGraphQlClient(
    private val prefs: AppPrefs,
    private val http: SuwayomiHttpClient,
) {
    val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    suspend fun <T> execute(
        query: String,
        variables: JsonObject = buildJsonObject {},
        deserializer: DeserializationStrategy<T>,
        authenticated: Boolean = true,
        baseUrlOverride: String? = null,
    ): T = withContext(Dispatchers.IO) {
        val baseUrl = baseUrlOverride?.let { AppPrefs.normalizeServerUrl(it) } ?: prefs.serverUrl
        if (baseUrl.isBlank()) throw GraphQlException("Configura la URL del servidor.")
        val bodyString = buildJsonObject {
            put("query", query)
            put("variables", variables)
        }.toString()

        if (!authenticated) {
            val responseJson = performPlainRequest("$baseUrl/api/graphql", bodyString)
            return@withContext parseData(responseJson, deserializer)
        }

        http.ensureFreshAccessToken()
        val firstAttempt = performAuthedRequest("$baseUrl/api/graphql", bodyString)
        if (firstAttempt.isUnauthorized) {
            val refreshed = http.refreshAccessToken()
            if (refreshed != null) {
                val secondAttempt = performAuthedRequest("$baseUrl/api/graphql", bodyString)
                if (secondAttempt.isUnauthorized) {
                    prefs.setAuthRequired(true)
                    throw GraphQlException("Sesión expirada. Vuelve a iniciar sesión.", isUnauthorized = true)
                }
                return@withContext parseData(secondAttempt.root, deserializer)
            }
            if (prefs.refreshToken.isNullOrBlank()) {
                prefs.setAuthRequired(true)
            }
            throw GraphQlException("No autorizado. Inicia sesión de nuevo.", isUnauthorized = true)
        }
        parseData(firstAttempt.root, deserializer)
    }

    private data class RawAttempt(
        val root: JsonObject?,
        val isUnauthorized: Boolean,
        val httpCode: Int,
    )

    private fun performPlainRequest(url: String, payload: String): JsonObject {
        val request = Request.Builder()
            .url(url)
            .post(payload.toRequestBody(jsonMediaType))
            .header("Accept", "application/graphql-response+json, application/json")
            .build()

        http.serverClient.newCall(request).execute().use { res ->
            val text = res.body?.string().orEmpty()
            if (res.code == 401 || res.code == 403) {
                throw GraphQlException("Credenciales incorrectas.", isUnauthorized = true)
            }
            // Rate limit on login attempts (see infra/caddy/Caddyfile).
            if (res.code == 429) {
                throw GraphQlException("Demasiados intentos. Espera unos minutos y vuelve a probar.", httpCode = res.code)
            }
            val root = runCatching { json.decodeFromString(JsonObject.serializer(), text) }.getOrNull()
                ?: throw GraphQlException("Respuesta inválida del servidor (HTTP ${res.code}).", httpCode = res.code)
            if (!res.isSuccessful) {
                val msg = extractErrorMessages(root).firstOrNull()?.let { SuwayomiAuth.conciseErrorMessage(it) }
                    ?: "Error del servidor (HTTP ${res.code})."
                throw GraphQlException(msg, httpCode = res.code)
            }
            return root
        }
    }

    private fun performAuthedRequest(url: String, payload: String): RawAttempt {
        val request = Request.Builder()
            .url(url)
            .post(payload.toRequestBody(jsonMediaType))
            .header("Accept", "application/graphql-response+json, application/json")
            .build()

        http.authServerClient.newCall(request).execute().use { res ->
            val text = res.body?.string().orEmpty()
            if (res.code == 401 || res.code == 403) {
                return RawAttempt(null, isUnauthorized = true, httpCode = res.code)
            }
            val root = runCatching { json.decodeFromString(JsonObject.serializer(), text) }.getOrNull()
                ?: throw GraphQlException("Respuesta inválida del servidor (HTTP ${res.code}).")
            val messages = extractErrorMessages(root)
            if (SuwayomiAuth.isUnauthorizedGraphQLErrors(messages)) {
                return RawAttempt(root, isUnauthorized = true, httpCode = res.code)
            }
            return RawAttempt(root, isUnauthorized = false, httpCode = res.code)
        }
    }

    private fun <T> parseData(root: JsonObject?, deserializer: DeserializationStrategy<T>): T {
        if (root == null) throw GraphQlException("Sin respuesta del servidor.")
        val messages = extractErrorMessages(root)
        if (messages.isNotEmpty()) {
            val isUnauth = SuwayomiAuth.isUnauthorizedGraphQLErrors(messages)
            if (isUnauth) prefs.setAuthRequired(true)
            throw GraphQlException(SuwayomiAuth.conciseErrorMessage(messages.first()), isUnauthorized = isUnauth)
        }
        val data: JsonElement = root["data"]
            ?: throw GraphQlException("La respuesta no contiene datos.")
        return json.decodeFromJsonElement(deserializer, data)
    }

    private fun extractErrorMessages(root: JsonObject): List<String> {
        val arr = root["errors"] as? JsonArray ?: return emptyList()
        return arr.mapNotNull { elem ->
            runCatching { elem.jsonObject["message"]?.jsonPrimitive?.content }.getOrNull()
        }
    }
}
