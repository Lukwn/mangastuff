package com.lukwn.lectormanga.data.covers

import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.data.network.MetaEntry
import com.lukwn.lectormanga.data.network.SuwayomiApi
import com.lukwn.lectormanga.data.storage.CoverStore
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

class CoverRepository(
    private val api: SuwayomiApi,
    private val coversApi: CoversApi,
    private val recommendations: RecommendationRepository,
    private val aniList: AniListApi,
    private val store: CoverStore,
    private val scope: CoroutineScope,
    private val nowMs: () -> Long = System::currentTimeMillis,
) {
    private class CachedVolumes(val volumes: List<Volume>, val savedAt: Long)

    /** By AniList id; the one used longest ago goes first. */
    private val volumeCache = object : LinkedHashMap<Int, CachedVolumes>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<Int, CachedVolumes>) = size > CACHED_MANGAS
    }

    private class Upload(val imageHash: Int, val id: String)

    /** Uploads not yet pointed at, by manga: trying again sends the same id. */
    private val uploads = ConcurrentHashMap<Int, Upload>()

    private val _changes = MutableStateFlow(0)

    /** Counts the covers changed here, for the screens that stay alive below to load again. */
    val changes: StateFlow<Int> = _changes.asStateFlow()

    suspend fun volumes(mangaId: Int, title: String, meta: List<MetaEntry>): List<Volume> {
        val aniListId = recommendations.aniListId(mangaId, title, meta) ?: return emptyList()
        synchronized(volumeCache) { volumeCache[aniListId] }
            ?.takeIf { nowMs() - it.savedAt in 0 until DAY_MS }
            ?.let { return it.volumes }
        val volumes = coversApi.volumes(aniListId, titles(aniListId, title))
        synchronized(volumeCache) { volumeCache[aniListId] = CachedVolumes(volumes, nowMs()) }
        return volumes
    }

    /** A picture of the service, by the url it gives for it. */
    suspend fun download(imageUrl: String, dest: File) = coversApi.download(imageUrl.removePrefix("/api/clips"), dest)

    private suspend fun titles(aniListId: Int, title: String): List<String> {
        // Without the titles of AniList, the one of the source will do.
        val media = try {
            aniList.fetchMediaByIds(listOf(aniListId)).firstOrNull()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            null
        }
        return listOfNotNull(media?.title?.english, media?.title?.romaji, title)
            .map { it.trim().take(MAX_TITLE) }
            .filter { it.isNotEmpty() }
            .distinct()
    }

    /**
     * Makes [image] the cover of the manga, or the original one if it is null.
     * Returns [previous], which is what undoing writes back.
     */
    suspend fun set(mangaId: Int, previous: String, image: ByteArray?): String {
        if (image == null) {
            write(mangaId, "")
            return previous
        }
        val hash = image.contentHashCode()
        val upload = uploads[mangaId]?.takeIf { it.imageHash == hash }
            ?: Upload(hash, UUID.randomUUID().toString()).also { uploads[mangaId] = it }
        write(mangaId, coversApi.upload(upload.id, image))
        uploads.remove(mangaId)
        return previous
    }

    /** Points the manga at an uploaded cover ('' = the original). */
    suspend fun write(mangaId: Int, value: String) {
        api.setMangaMetas(mapOf(mangaId to MetaEntry(OWN_COVER_META, value)))
        _changes.update { it + 1 }
        scope.launch { store.sync(mangaId, null, value) }
    }

    private companion object {
        const val CACHED_MANGAS = 8
        /** The service takes titles up to this long. */
        const val MAX_TITLE = 300
        const val DAY_MS = 24L * 60L * 60L * 1000L
    }
}
