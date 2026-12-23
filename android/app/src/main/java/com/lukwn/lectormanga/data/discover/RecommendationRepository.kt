package com.lukwn.lectormanga.data.discover

import android.util.Log
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.MediaExtras
import com.lukwn.lectormanga.data.network.MetaEntry
import com.lukwn.lectormanga.data.network.SuwayomiApi
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.put

/** Personal recommendations and the «No me interesa» list, shared with the web through Suwayomi. */
class RecommendationRepository(
    private val api: SuwayomiApi,
    private val aniList: AniListApi,
    private val cacheFile: File,
    private val scope: CoroutineScope,
    private val nowMs: () -> Long = System::currentTimeMillis,
) {
    @Serializable
    data class Personal(
        val seeds: List<Seed> = emptyList(),
        val ranked: List<RankedRecommendation> = emptyList(),
        val media: List<DiscoverMedia> = emptyList(),
    )

    @Serializable
    private data class Cached(val seedsKey: String, val savedAt: Long, val data: Personal)

    private val json = Json { ignoreUnknownKeys = true }
    private val _hidden = MutableStateFlow<Map<Int, String>>(emptyMap())

    /** AniList id → title of what the user is not interested in. */
    val hidden: StateFlow<Map<Int, String>> = _hidden.asStateFlow()

    /** Another account is signing in: none of this is about its library. */
    fun clear() {
        _hidden.value = emptyMap()
        hiddenLoaded = false
        cacheFile.delete()
    }

    /** Whether [hidden] is what the server has, and not only what was changed here. */
    var hiddenLoaded = false
        private set

    suspend fun refreshHidden() {
        _hidden.value = api.globalMetas(Recommender.HIDDEN_MEDIA_PREFIX).mapNotNull { meta ->
            meta.key.removePrefix(Recommender.HIDDEN_MEDIA_PREFIX).toIntOrNull()?.let { it to hiddenTitle(meta.value) }
        }.toMap()
        hiddenLoaded = true
    }

    /** Applied at once, undone if the server cannot save it. */
    suspend fun setHidden(mediaId: Int, title: String, hide: Boolean) {
        val before = _hidden.value[mediaId]
        _hidden.update { if (hide) it + (mediaId to title) else it - mediaId }
        val key = "${Recommender.HIDDEN_MEDIA_PREFIX}$mediaId"
        try {
            if (hide) {
                api.setGlobalMeta(key, buildJsonObject { put("t", title) }.toString())
            } else {
                api.deleteGlobalMeta(key)
            }
        } catch (e: Throwable) {
            _hidden.update { if (before != null) it + (mediaId to before) else it - mediaId }
            throw e
        }
    }

    private fun hiddenTitle(value: String): String =
        runCatching { (json.decodeFromString<JsonObject>(value)["t"] as? JsonPrimitive)?.contentOrNull }.getOrNull()
            ?: "Sin título"

    /**
     * What to recommend from this library. Renewed once a day or when the mangas that weigh
     * most change: AniList limits requests, and what readers recommend changes slowly.
     */
    suspend fun personal(mangas: List<MangaCard>): Personal = withContext(Dispatchers.IO) {
        val now = nowMs() / 1000L
        val picked = Recommender.pickSeeds(mangas.map { it.toLibraryEntry() }, now)
        val seedsKey = picked.map { it.entry.id }.sorted().joinToString(",")
        readCache(seedsKey)?.let { return@withContext it }

        val metas = mangas.associate { it.id to it.meta }
        val stored = picked.associate { it.entry.id to Recommender.storedId(metas[it.entry.id].orEmpty(), now) }
        val missing = picked.map { it.entry }.filter { stored[it.id] == StoredId.Unknown }
        val matched = missing.map { it.id }.zip(aniList.matchTitles(missing.map { it.title })).toMap()
        saveAniListIds(matched, now)

        val seeds = picked
            .mapNotNull { (entry, weight) ->
                val mediaId = (stored[entry.id] as? StoredId.Found)?.mediaId ?: matched[entry.id]
                mediaId?.let { Seed(it, Recommender.cleanTitle(entry.title), weight) }
            }
            // The same manga from two sources counts once.
            .distinctBy { it.mediaId }
        val data = if (seeds.isEmpty()) {
            Personal()
        } else {
            val owned = LibraryIndex(mangas, now)
            val ranked = Recommender.rank(seeds, aniList.fetchRecommendationGraph(seeds.map { it.mediaId }))
                .filter { it.id !in owned && it.id !in _hidden.value }
                .take(AniListApi.MAX_MEDIA_PER_REQUEST)
            Personal(seeds, ranked, aniList.fetchMediaByIds(ranked.map { it.id }))
        }
        runCatching { cacheFile.writeText(json.encodeToString(Cached.serializer(), Cached(seedsKey, nowMs(), data))) }
        data
    }

    fun shelves(
        personal: Personal,
        mangas: List<MangaCard>,
        hidden: Map<Int, String>,
        origin: String,
    ): PersonalShelves {
        val library = LibraryIndex(mangas, nowMs() / 1000L)
        return Recommender.buildShelves(personal.ranked, personal.seeds, personal.media.associateBy { it.id }) { media ->
            media.format != "NOVEL" &&
                (origin == "ALL" || media.countryOfOrigin == origin) &&
                media.id !in hidden &&
                media !in library
        }
    }

    /** The AniList entry of a manga, matching its title the first time; null if it is not there. */
    suspend fun aniListId(mangaId: Int, title: String, meta: List<MetaEntry>): Int? {
        val now = nowMs() / 1000L
        return when (val stored = Recommender.storedId(meta, now)) {
            is StoredId.Found -> stored.mediaId
            StoredId.NotOnAniList -> null
            StoredId.Unknown ->
                aniList.matchTitles(listOf(title)).first().also { saveAniListIds(mapOf(mangaId to it), now) }
        }
    }

    /** What is recommended after a manga and what it is related to; empty if it is not on AniList. */
    suspend fun relatedTo(mangaId: Int, title: String, meta: List<MetaEntry>): MediaExtras {
        val mediaId = aniListId(mangaId, title, meta) ?: return MediaExtras()
        return aniList.fetchRelated(mediaId)
    }

    /** For every device. Failing only means matching the titles again. */
    private fun saveAniListIds(matches: Map<Int, Int?>, nowSeconds: Long) {
        if (matches.isEmpty()) return
        scope.launch {
            try {
                api.setMangaMetas(
                    matches.mapValues { (_, mediaId) ->
                        MetaEntry(Recommender.ANILIST_ID_META, Recommender.encodeAniListId(mediaId, nowSeconds))
                    },
                )
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                Log.w("Recommendations", "Failed to save AniList ids", e)
            }
        }
    }

    private fun readCache(seedsKey: String): Personal? =
        runCatching { json.decodeFromString(Cached.serializer(), cacheFile.readText()) }
            .getOrNull()
            ?.takeIf { it.seedsKey == seedsKey && nowMs() - it.savedAt in 0 until DAY_MS }
            ?.data

    private companion object {
        const val DAY_MS = 24L * 60L * 60L * 1000L
    }
}
