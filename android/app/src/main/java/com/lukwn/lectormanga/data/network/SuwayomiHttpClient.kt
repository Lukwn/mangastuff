package com.lukwn.lectormanga.data.network

import com.lukwn.lectormanga.data.prefs.AppPrefs
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.Authenticator
import okhttp3.CookieJar
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.Route

class SuwayomiHttpClient(
    private val prefs: AppPrefs,
) {
    private val refreshMutex = Mutex()
    private val json = Json { ignoreUnknownKeys = true }
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    /**
     * Plain client with NO Authorization header and NO cookies.
     * Required for Suwayomi `login`, `refreshToken`, `aboutServer`, and AniList requests:
     * Suwayomi throws `Cannot login while already logged-in` if any auth token is sent.
     */
    val plainClient: OkHttpClient = OkHttpClient.Builder()
        .cookieJar(CookieJar.NO_COOKIES)
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    /**
     * [plainClient] for the user's server. Its requests carry the password or the refresh
     * token, and a redirect (307/308) would hand them to whatever host it points to.
     */
    val serverClient: OkHttpClient = plainClient.newBuilder().withoutRedirects().build()

    /**
     * Authenticated client attaching `Authorization: Bearer <token>` on every request to the
     * user's server (never to other hosts, e.g. AniList covers) and performing single-flight token refresh on HTTP 401 (for images & downloads).
     */
    val authClient: OkHttpClient = plainClient.newBuilder()
        .addInterceptor { chain ->
            val request = chain.request()
            val token = prefs.accessToken
            val authed = if (
                !token.isNullOrBlank() &&
                request.header("Authorization") == null &&
                SuwayomiAuth.isServerUrl(request.url, prefs.serverUrl)
            ) {
                request.newBuilder()
                    .header("Authorization", "Bearer $token")
                    .build()
            } else {
                request
            }
            chain.proceed(authed)
        }
        .authenticator(
            Authenticator { _: Route?, response: Response ->
                if (responseCount(response) >= 2) return@Authenticator null
                if (!SuwayomiAuth.isServerUrl(response.request.url, prefs.serverUrl)) return@Authenticator null
                val requestToken = response.request.header("Authorization")?.removePrefix("Bearer ")?.trim()
                val currentToken = prefs.accessToken
                val nextToken = if (!currentToken.isNullOrBlank() && currentToken != requestToken) {
                    currentToken
                } else {
                    runBlocking { refreshAccessToken() }
                } ?: return@Authenticator null
                response.request.newBuilder()
                    .header("Authorization", "Bearer $nextToken")
                    .build()
            },
        )
        .build()

    /** [authClient] for GraphQL: like [serverClient], it never follows a redirect. */
    val authServerClient: OkHttpClient = authClient.newBuilder().withoutRedirects().build()

    suspend fun ensureFreshAccessToken(): String? {
        val current = prefs.accessToken
        if (!current.isNullOrBlank() && !SuwayomiAuth.isTokenStale(current)) {
            return current
        }
        return if (!prefs.refreshToken.isNullOrBlank()) {
            refreshAccessToken() ?: current
        } else {
            current
        }
    }

    /**
     * Single-flight refresh using `serverClient`. Transient network errors preserve the
     * stored refresh token so offline reading isn't wiped out.
     */
    suspend fun refreshAccessToken(): String? = refreshMutex.withLock {
        val refreshToken = prefs.refreshToken
        if (refreshToken.isNullOrBlank()) {
            prefs.setAuthRequired(true)
            return@withLock null
        }

        val payload = buildJsonObject {
            put(
                "query",
                """mutation RefreshToken(${'$'}refreshToken: String!) {
                    refreshToken(input: { refreshToken: ${'$'}refreshToken }) {
                        accessToken
                    }
                }""".trimIndent(),
            )
            put("variables", buildJsonObject { put("refreshToken", refreshToken) })
        }

        val request = Request.Builder()
            .url("${prefs.serverUrl}/api/graphql")
            .post(payload.toString().toRequestBody(jsonMediaType))
            .header("Accept", "application/graphql-response+json, application/json")
            .build()

        val response = try {
            serverClient.newCall(request).execute()
        } catch (_: IOException) {
            return@withLock null
        }

        response.use { res ->
            if (res.code == 401 || res.code == 403) {
                prefs.clearAuth()
                prefs.setAuthRequired(true)
                return@withLock null
            }

            val bodyText = res.body?.string().orEmpty()
            val root = runCatching { json.decodeFromString(JsonObject.serializer(), bodyText) }.getOrNull()
                ?: return@withLock null

            val errors = root["errors"] as? JsonArray
            val nextToken = root["data"]
                ?.jsonObject?.get("refreshToken")
                ?.jsonObject?.get("accessToken")
                ?.jsonPrimitive?.content

            if (!res.isSuccessful || !errors.isNullOrEmpty() || nextToken.isNullOrBlank()) {
                prefs.clearAuth()
                prefs.setAuthRequired(true)
                return@withLock null
            }

            prefs.updateAccessToken(nextToken)
            nextToken
        }
    }

    private fun OkHttpClient.Builder.withoutRedirects() = followRedirects(false).followSslRedirects(false)

    private fun responseCount(response: Response): Int {
        var count = 1
        var current = response.priorResponse
        while (current != null) {
            count++
            current = current.priorResponse
        }
        return count
    }
}
