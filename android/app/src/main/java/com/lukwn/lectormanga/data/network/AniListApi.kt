package com.lukwn.lectormanga.data.network

import com.lukwn.lectormanga.data.discover.MediaRecommendation
import com.lukwn.lectormanga.data.discover.Recommender
import java.io.IOException
import java.util.Calendar
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.nullable
import kotlinx.serialization.builtins.serializer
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
    private val endpoint: String = ENDPOINT,
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    private class CachedHome(val data: DiscoverHomeData, val savedAt: Long)

    private val homeCache = ConcurrentHashMap<String, CachedHome>()

    private class Kept(val data: Any, val savedAt: Long)

    private val keptAnswers = ConcurrentHashMap<String, Kept>()

    @Suppress("UNCHECKED_CAST")
    private suspend fun <T : Any> kept(key: String, ask: suspend () -> T): T {
        keptAnswers[key]?.takeIf { System.currentTimeMillis() - it.savedAt < HOME_CACHE_MS }?.let { return it.data as T }
        return ask().also { keptAnswers[key] = Kept(it, System.currentTimeMillis()) }
    }

    /** Who made a manga, the most relevant first. */
    suspend fun fetchMangaStaff(mediaId: Int): List<StaffEdge> = kept("manga:$mediaId") {
        withContext(Dispatchers.IO) {
            @Serializable
            data class Edges(val edges: List<StaffEdge> = emptyList())
            @Serializable
            data class MediaWrap(val staff: Edges? = null)
            @Serializable
            data class Data(val media: MediaWrap? = null)

            val variables = buildJsonObject { put("id", mediaId) }
            execute(MANGA_STAFF_QUERY, variables, Data.serializer()).media?.staff?.edges.orEmpty()
        }
    }

    /** Someone and their manga, the most popular first; [MAX_STAFF_PAGES] pages at most. */
    suspend fun fetchStaff(staffId: Int): StaffPage = kept("staff:$staffId") {
        withContext(Dispatchers.IO) {
            @Serializable
            data class PageInfo(val hasNextPage: Boolean = false)
            @Serializable
            data class Works(val pageInfo: PageInfo = PageInfo(), val edges: List<StaffWorkEdge> = emptyList())
            @Serializable
            data class Data(@SerialName("Staff") val staff: JsonObject)

            val works = ArrayList<StaffWorkEdge>()
            var page = 1
            var staff: Staff
            do {
                val variables = buildJsonObject {
                    put("id", staffId)
                    put("page", page)
                }
                val raw = execute(STAFF_QUERY, variables, Data.serializer()).staff
                staff = json.decodeFromJsonElement(Staff.serializer(), raw)
                val media = raw["staffMedia"]?.let { json.decodeFromJsonElement(Works.serializer(), it) } ?: Works()
                works += media.edges
            } while (media.pageInfo.hasNextPage && ++page <= MAX_STAFF_PAGES)
            StaffPage(staff, works)
        }
    }

    /**
     * Kept in memory for a while: it is asked for every time the home tab opens, it hardly
     * changes in a day and AniList limits requests.
     */
    suspend fun fetchDiscoverHome(
        origin: String, // ALL, JP, KR, CN
        fresh: Boolean = false,
    ): DiscoverHomeData {
        val cached = homeCache[origin]
        if (!fresh && cached != null && System.currentTimeMillis() - cached.savedAt < HOME_CACHE_MS) return cached.data
        return requestDiscoverHome(origin).also { homeCache[origin] = CachedHome(it, System.currentTimeMillis()) }
    }

    private suspend fun requestDiscoverHome(origin: String): DiscoverHomeData = withContext(Dispatchers.IO) {
        val minStartDate = monthsAgoFuzzyDate(18)
        // IMPORTANT: Omit optional filter variables instead of sending null — AniList treats explicit null as IS NULL.
        val variables = buildJsonObject {
            put("minStartDate", minStartDate)
            if (origin != "ALL") put("country", origin)
        }

        @Serializable
        data class Page(val media: List<DiscoverMedia> = emptyList())
        @Serializable
        data class Data(
            val trending: Page? = null,
            val newReleases: Page? = null,
            val popularReleasing: Page? = null,
            val topRated: Page? = null,
        )

        val data = execute(DISCOVER_HOME_QUERY, variables, Data.serializer())
        DiscoverHomeData(
            trending = data.trending?.media.orEmpty(),
            newReleases = data.newReleases?.media.orEmpty(),
            popularReleasing = data.popularReleasing?.media.orEmpty(),
            topRated = data.topRated?.media.orEmpty(),
        )
    }

    suspend fun fetchDiscoverBrowse(
        page: Int,
        origin: String,
        genres: List<String>,
        tags: List<String>,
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
            if (tags.isNotEmpty()) {
                put("tags", buildJsonArray { tags.forEach { add(JsonPrimitive(it)) } })
                put("minTagRank", MIN_TAG_RANK)
            }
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

    /** What is recommended after a manga and what it is related to, in one request. */
    suspend fun fetchRelated(mediaId: Int): MediaExtras = kept("related:$mediaId") {
        withContext(Dispatchers.IO) {
            @Serializable
            data class RecNode(val mediaRecommendation: DiscoverMedia? = null)
            @Serializable
            data class Recs(val nodes: List<RecNode> = emptyList())
            @Serializable
            data class Relations(val edges: List<RelationEdge> = emptyList())
            @Serializable
            data class MediaWrap(val recommendations: Recs? = null, val relations: Relations? = null)
            @Serializable
            data class Data(val media: MediaWrap? = null)

            val vars = buildJsonObject { put("id", mediaId) }
            val media = execute(RECOMMENDATIONS_QUERY, vars, Data.serializer()).media
            val seen = HashSet<Int>()
            MediaExtras(
                recommendations = media?.recommendations?.nodes.orEmpty()
                    .mapNotNull { it.mediaRecommendation }
                    .filter { it.isRecommendable() && seen.add(it.id) },
                relations = media?.relations?.edges.orEmpty(),
            )
        }
    }

    /** Empty after failing. */
    suspend fun fetchRecommendations(mediaId: Int): List<DiscoverMedia> = try {
        fetchRelated(mediaId).recommendations
    } catch (e: CancellationException) {
        throw e
    } catch (_: Exception) {
        emptyList()
    }

    /** The characters of a manga, the main ones first. Never their descriptions or other names: spoilers. */
    suspend fun fetchCast(mediaId: Int): List<CastMember> = kept("cast:$mediaId") {
        withContext(Dispatchers.IO) {
            @Serializable
            data class Image(val large: String? = null)
            @Serializable
            data class Node(val id: Int, val name: StaffName = StaffName(), val image: Image? = null)
            @Serializable
            data class Edge(val role: String? = null, val node: Node)
            @Serializable
            data class Characters(val edges: List<Edge> = emptyList())
            @Serializable
            data class MediaWrap(val characters: Characters? = null)
            @Serializable
            data class Data(val media: MediaWrap? = null)

            val vars = buildJsonObject { put("id", mediaId) }
            execute(CAST_QUERY, vars, Data.serializer()).media?.characters?.edges.orEmpty().map { edge ->
                CastMember(
                    id = edge.node.id,
                    role = edge.role,
                    name = edge.node.name,
                    // AniList's placeholder for who has no picture.
                    imageUrl = edge.node.image?.large?.takeUnless { it.endsWith("/default.jpg") },
                )
            }
        }
    }

    /** No anime, novels or adult entries. */
    private fun DiscoverMedia.isRecommendable() = type == "MANGA" && isAdult != true && format != "NOVEL"

    /** Ids and votes of what is recommended after each of [ids] (up to 25), in one request. */
    suspend fun fetchRecommendationGraph(ids: List<Int>): Map<Int, List<MediaRecommendation>> = withContext(Dispatchers.IO) {
        @Serializable
        data class RecNode(val rating: Int? = null, val mediaRecommendation: DiscoverMedia? = null)
        @Serializable
        data class Recs(val nodes: List<RecNode?> = emptyList())
        @Serializable
        data class Item(val id: Int, val recommendations: Recs? = null)
        @Serializable
        data class Page(val media: List<Item> = emptyList())
        @Serializable
        data class Data(val page: Page? = null)

        val data = execute(RECOMMENDATION_GRAPH_QUERY, idsVariable(ids), Data.serializer())
        data.page?.media.orEmpty().associate { item ->
            item.id to item.recommendations?.nodes.orEmpty()
                .mapNotNull { node ->
                    node?.mediaRecommendation
                        ?.takeIf { it.isRecommendable() }
                        ?.let { MediaRecommendation(it.id, node.rating ?: 0) }
                }
                .distinctBy { it.id }
        }
    }

    /** Up to [MAX_MEDIA_PER_REQUEST] entries by id, in no particular order. */
    suspend fun fetchMediaByIds(ids: List<Int>): List<DiscoverMedia> = withContext(Dispatchers.IO) {
        if (ids.isEmpty()) return@withContext emptyList()
        @Serializable
        data class Page(val media: List<DiscoverMedia> = emptyList())
        @Serializable
        data class Data(val page: Page? = null)

        execute(MEDIA_BY_ID_QUERY, idsVariable(ids), Data.serializer()).page?.media.orEmpty()
    }

    /**
     * Which AniList entry each title is, or null if none fits. All titles travel in one
     * request, but AniList counts each search against its limit of 30 per minute.
     */
    suspend fun matchTitles(titles: List<String>): List<Int?> = withContext(Dispatchers.IO) {
        if (titles.isEmpty()) return@withContext emptyList()
        @Serializable
        data class Page(val media: List<DiscoverMedia> = emptyList())

        val variables = buildJsonObject {
            titles.forEachIndexed { i, title -> put("q$i", Recommender.cleanTitle(title)) }
        }
        val parameters = titles.indices.joinToString { "\$q$it: String" }
        val searches = titles.indices.joinToString(" ") {
            "s$it: Page(page: 1, perPage: 5) { media(search: \$q$it, type: MANGA, format_in: [MANGA, ONE_SHOT]) " +
                "{ id title { romaji english native } synonyms popularity } }"
        }
        val data = execute(
            "query MatchTitles($parameters) { $searches }",
            variables,
            MapSerializer(String.serializer(), Page.serializer().nullable),
        )
        titles.mapIndexed { i, title -> Recommender.bestTitleMatch(title, data["s$i"]?.media.orEmpty()) }
    }

    private fun idsVariable(ids: List<Int>) = buildJsonObject {
        put("ids", buildJsonArray { ids.forEach { add(JsonPrimitive(it)) } })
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
            .url(endpoint)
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
        const val MAX_MEDIA_PER_REQUEST = 50

        /** A tag must describe the manga, not just appear in it (AniList ranks them 0–100). */
        private const val MIN_TAG_RANK = 60

        private const val MAX_STAFF_PAGES = 4

        private const val HOME_CACHE_MS = 60 * 60_000L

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

        private const val MANGA_STAFF_QUERY = """
            query MangaStaff(${'$'}id: Int!) {
                media: Media(id: ${'$'}id, type: MANGA) {
                    staff(sort: [RELEVANCE], perPage: 12) { edges { role node { id name { full native } } } }
                }
            }
        """

        private const val STAFF_QUERY = """
            query AuthorWorks(${'$'}id: Int!, ${'$'}page: Int!) {
                Staff(id: ${'$'}id) {
                    id
                    name { full native }
                    yearsActive
                    staffMedia(type: MANGA, sort: [POPULARITY_DESC], page: ${'$'}page, perPage: 25) {
                        pageInfo { hasNextPage }
                        edges { staffRole node { $MEDIA_FIELDS isAdult } }
                    }
                }
            }
        """

        private const val DISCOVER_HOME_QUERY = """
            query DiscoverHome(
                ${'$'}country: CountryCode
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
            }
        """

        private const val DISCOVER_BROWSE_QUERY = """
            query DiscoverBrowse(
                ${'$'}page: Int!
                ${'$'}country: CountryCode
                ${'$'}genres: [String]
                ${'$'}tags: [String]
                ${'$'}minTagRank: Int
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
                        tag_in: ${'$'}tags
                        minimumTagRank: ${'$'}minTagRank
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
                    recommendations(page: 1, perPage: 25, sort: [RATING_DESC]) {
                        nodes {
                            mediaRecommendation {
                                type
                                isAdult
                                $MEDIA_FIELDS
                            }
                        }
                    }
                    relations {
                        edges {
                            relationType(version: 2)
                            node {
                                type
                                isAdult
                                $MEDIA_FIELDS
                            }
                        }
                    }
                }
            }
        """

        private const val CAST_QUERY = """
            query Cast(${'$'}id: Int!) {
                media: Media(id: ${'$'}id, type: MANGA) {
                    characters(sort: [ROLE, RELEVANCE, ID], perPage: 25) {
                        edges { role node { id name { full native } image { large } } }
                    }
                }
            }
        """

        private const val RECOMMENDATION_GRAPH_QUERY = """
            query RecommendationGraph(${'$'}ids: [Int]) {
                page: Page(page: 1, perPage: 25) {
                    media(id_in: ${'$'}ids, type: MANGA) {
                        id
                        recommendations(page: 1, perPage: 25, sort: [RATING_DESC]) {
                            nodes { rating mediaRecommendation { id type format isAdult } }
                        }
                    }
                }
            }
        """

        private const val MEDIA_BY_ID_QUERY = """
            query MediaById(${'$'}ids: [Int]) {
                page: Page(page: 1, perPage: 50) {
                    media(id_in: ${'$'}ids, type: MANGA, isAdult: false) { $MEDIA_FIELDS }
                }
            }
        """
    }
}
