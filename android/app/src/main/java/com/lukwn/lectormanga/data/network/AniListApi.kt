package com.lukwn.lectormanga.data.network

import java.io.IOException
import java.util.Calendar
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

class AniListApi(
    private val plainClient: OkHttpClient,
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    suspend fun fetchDiscoverHome(
        origin: String, // ALL, JP, KR, CN
        genres: List<String>,
    ): DiscoverHomeData = withContext(Dispatchers.IO) {
        val minStartDate = monthsAgoFuzzyDate(18)
        // IMPORTANT: Omit optional filter variables instead of sending null — AniList treats explicit null as IS NULL.
        val variables = buildJsonObject {
            put("hasGenres", genres.isNotEmpty())
            put("minStartDate", minStartDate)
            if (origin != "ALL") put("country", origin)
            if (genres.isNotEmpty()) {
                put("genres", buildJsonArray { genres.forEach { add(JsonPrimitive(it)) } })
            }
        }

        @Serializable
        data class Page(val media: List<DiscoverMedia> = emptyList())
        @Serializable
        data class Data(
            val trending: Page? = null,
            val newReleases: Page? = null,
            val popularReleasing: Page? = null,
            val topRated: Page? = null,
            val recommended: Page? = null,
        )

        val data = execute(DISCOVER_HOME_QUERY, variables, Data.serializer())
        DiscoverHomeData(
            trending = data.trending?.media.orEmpty(),
            newReleases = data.newReleases?.media.orEmpty(),
            popularReleasing = data.popularReleasing?.media.orEmpty(),
            topRated = data.topRated?.media.orEmpty(),
            recommended = data.recommended?.media.orEmpty(),
        )
    }

    suspend fun fetchDiscoverBrowse(
        page: Int,
        origin: String,
        genres: List<String>,
        status: String, // ALL, RELEASING, FINISHED
        sort: String, // TRENDING, POPULAR, SCORE, NEW
    ): DiscoverPageResult = withContext(Dispatchers.IO) {
        val sortList = when (sort) {
            "POPULAR" -> listOf("POPULARITY_DESC")
            "SCORE" -> listOf("SCORE_DESC", "POPULARITY_DESC")
            "NEW" -> listOf("POPULARITY_DESC")
            else -> listOf("TRENDING_DESC", "POPULARITY_DESC")
        }
        val variables = buildJsonObject {
            put("page", page)
            put("sort", buildJsonArray { sortList.forEach { add(JsonPrimitive(it)) } })
            if (origin != "ALL") put("country", origin)
            if (genres.isNotEmpty()) put("genres", buildJsonArray { genres.forEach { add(JsonPrimitive(it)) } })
            if (status != "ALL") {
                put("status", status)
            } else if (sort == "NEW") {
                put("statusIn", buildJsonArray { add(JsonPrimitive("RELEASING")); add(JsonPrimitive("FINISHED")) })
            }
            if (sort == "NEW") {
                put("minStartDate", monthsAgoFuzzyDate(18))
            }
        }

        @Serializable
        data class PageInfo(val hasNextPage: Boolean = false)
        @Serializable
        data class BrowsePage(val pageInfo: PageInfo = PageInfo(), val media: List<DiscoverMedia> = emptyList())
        @Serializable
        data class Data(val browse: BrowsePage? = null)

        val data = execute(DISCOVER_BROWSE_QUERY, variables, Data.serializer())
        DiscoverPageResult(
            items = data.browse?.media.orEmpty(),
            hasNextPage = data.browse?.pageInfo?.hasNextPage == true,
        )
    }

    suspend fun fetchRecommendations(mediaId: Int): List<DiscoverMedia> = withContext(Dispatchers.IO) {
        @Serializable
        data class RecNode(val mediaRecommendation: DiscoverMedia? = null)
        @Serializable
        data class Recs(val nodes: List<RecNode> = emptyList())
        @Serializable
        data class MediaWrap(val recommendations: Recs? = null)
        @Serializable
        data class Data(val media: MediaWrap? = null)

        val vars = buildJsonObject { put("id", mediaId) }
        val data = runCatching { execute(RECOMMENDATIONS_QUERY, vars, Data.serializer()) }.getOrNull()
            ?: return@withContext emptyList()
        val seen = HashSet<Int>()
        data.media?.recommendations?.nodes.orEmpty()
            .mapNotNull { it.mediaRecommendation }
            .filter { it.isAdult != true && it.format != "NOVEL" && seen.add(it.id) }
    }

    private fun <T> execute(
        query: String,
        variables: JsonObject,
        deserializer: kotlinx.serialization.DeserializationStrategy<T>,
    ): T {
        val body = buildJsonObject {
            put("query", query)
            put("variables", variables)
        }.toString()
        val req = Request.Builder()
            .url(ENDPOINT)
            .post(body.toRequestBody(jsonMediaType))
            .header("Accept", "application/json")
            .build()
        plainClient.newCall(req).execute().use { res ->
            if (res.code == 429) {
                throw IOException("AniList ha limitado las peticiones temporalmente.")
            }
            val text = res.body?.string().orEmpty()
            val root = runCatching { json.decodeFromString(JsonObject.serializer(), text) }.getOrNull()
                ?: throw IOException("Error al consultar AniList (HTTP ${res.code}).")
            val errors = root["errors"] as? JsonArray
            if (!errors.isNullOrEmpty()) {
                val msg = errors.firstOrNull()?.jsonObject?.get("message")?.jsonPrimitive?.content
                throw IOException(msg ?: "Error al consultar AniList.")
            }
            val data = root["data"] ?: throw IOException("Error al consultar AniList (HTTP ${res.code}).")
            return json.decodeFromJsonElement(deserializer, data)
        }
    }

    private fun monthsAgoFuzzyDate(months: Int): Int {
        val cal = Calendar.getInstance()
        cal.add(Calendar.MONTH, -months)
        val year = cal.get(Calendar.YEAR)
        val month = cal.get(Calendar.MONTH) + 1
        return year * 10000 + month * 100 + 1
    }

    companion object {
        private const val ENDPOINT = "https://graphql.anilist.co"

        private const val MEDIA_FIELDS = """
            id
            title { romaji english native }
            synonyms
            coverImage { large extraLarge color }
            bannerImage
            averageScore
            popularity
            status
            countryOfOrigin
            format
            genres
            chapters
            startDate { year month }
            siteUrl
            description(asHtml: false)
        """

        private const val DISCOVER_HOME_QUERY = """
            query DiscoverHome(
                ${'$'}country: CountryCode
                ${'$'}genres: [String]
                ${'$'}hasGenres: Boolean!
                ${'$'}minStartDate: FuzzyDateInt
            ) {
                trending: Page(page: 1, perPage: 16) {
                    media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: ${'$'}country, isAdult: false, sort: [TRENDING_DESC, POPULARITY_DESC]) { $MEDIA_FIELDS }
                }
                newReleases: Page(page: 1, perPage: 16) {
                    media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: ${'$'}country, isAdult: false, status_in: [RELEASING, FINISHED], startDate_greater: ${'$'}minStartDate, sort: [POPULARITY_DESC]) { $MEDIA_FIELDS }
                }
                popularReleasing: Page(page: 1, perPage: 16) {
                    media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: ${'$'}country, isAdult: false, status: RELEASING, sort: [POPULARITY_DESC]) { $MEDIA_FIELDS }
                }
                topRated: Page(page: 1, perPage: 16) {
                    media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: ${'$'}country, isAdult: false, sort: [SCORE_DESC, POPULARITY_DESC]) { $MEDIA_FIELDS }
                }
                recommended: Page(page: 1, perPage: 20) @include(if: ${'$'}hasGenres) {
                    media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: ${'$'}country, isAdult: false, genre_in: ${'$'}genres, sort: [SCORE_DESC, POPULARITY_DESC]) { $MEDIA_FIELDS }
                }
            }
        """

        private const val DISCOVER_BROWSE_QUERY = """
            query DiscoverBrowse(
                ${'$'}page: Int!
                ${'$'}country: CountryCode
                ${'$'}genres: [String]
                ${'$'}status: MediaStatus
                ${'$'}statusIn: [MediaStatus]
                ${'$'}minStartDate: FuzzyDateInt
                ${'$'}sort: [MediaSort]
            ) {
                browse: Page(page: ${'$'}page, perPage: 24) {
                    pageInfo { hasNextPage }
                    media(
                        type: MANGA
                        format_in: [MANGA, ONE_SHOT]
                        countryOfOrigin: ${'$'}country
                        genre_in: ${'$'}genres
                        status: ${'$'}status
                        status_in: ${'$'}statusIn
                        startDate_greater: ${'$'}minStartDate
                        isAdult: false
                        sort: ${'$'}sort
                    ) { $MEDIA_FIELDS }
                }
            }
        """

        private const val RECOMMENDATIONS_QUERY = """
            query MediaRecommendations(${'$'}id: Int!) {
                media: Media(id: ${'$'}id, type: MANGA) {
                    recommendations(page: 1, perPage: 10, sort: [RATING_DESC]) {
                        nodes {
                            mediaRecommendation {
                                isAdult
                                $MEDIA_FIELDS
                            }
                        }
                    }
                }
            }
        """
    }
}
