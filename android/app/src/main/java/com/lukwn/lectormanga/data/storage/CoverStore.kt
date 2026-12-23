package com.lukwn.lectormanga.data.storage

import android.content.Context
import com.lukwn.lectormanga.data.covers.ownCoverId
import com.lukwn.lectormanga.data.covers.ownCoverPath
import com.lukwn.lectormanga.data.db.LocalLibraryDao
import com.lukwn.lectormanga.data.db.LocalMangaEntity
import com.lukwn.lectormanga.data.network.MangaCard
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * Covers of downloaded mangas, kept in internal storage so they show up offline. The file name
 * says which cover it is: `<mangaId>.jpg` is the source's and `<mangaId>-<id>.jpg` an own one,
 * so a change of cover is also another path for Coil.
 */
class CoverStore(
    private val context: Context,
    private val client: OkHttpClient,
    private val resolveUrl: (String?) -> String?,
    private val dao: LocalLibraryDao,
) {
    private val locks = ConcurrentHashMap<Int, Mutex>()

    private fun lock(mangaId: Int) = locks.getOrPut(mangaId) { Mutex() }

    /**
     * Path of the saved cover, downloading it if the one at [existingPath] is not the wanted one:
     * [ownCoverId], '' for the source's, or null when it is unknown and whatever is there will do.
     * If it cannot be obtained, the old one stays; null without any.
     */
    suspend fun ensure(
        mangaId: Int,
        existingPath: String?,
        thumbnailUrl: String?,
        ownCoverId: String?,
    ): String? = withContext(Dispatchers.IO) {
        val old = existingPath?.let(::File)?.takeIf { it.exists() }
        if (old != null && (ownCoverId == null || isCurrent(old.path, ownCoverId))) return@withContext old.absolutePath
        val own = ownCoverId.orEmpty()
        val url = resolveUrl(if (own.isEmpty()) thumbnailUrl else ownCoverPath(own))
            ?: return@withContext old?.absolutePath
        val dir = File(context.filesDir, DIR).apply { mkdirs() }
        val dest = File(dir, fileName(mangaId, own))
        // So that it is never half written.
        val temp = File(dir, "${dest.name}.tmp")
        try {
            client.newCall(Request.Builder().url(url).get().build()).execute().use { res ->
                val body = res.body?.takeIf { res.isSuccessful } ?: return@withContext old?.absolutePath
                temp.outputStream().use { body.byteStream().copyTo(it) }
            }
            if (temp.length() == 0L || !temp.renameTo(dest)) return@withContext old?.absolutePath
            if (old != null && old.absolutePath != dest.absolutePath) old.delete()
            dest.absolutePath
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            old?.absolutePath
        } finally {
            temp.delete()
        }
    }

    /** Records a downloaded manga with its cover. */
    suspend fun save(manga: LocalMangaEntity, thumbnailUrl: String?, ownCoverId: String?) {
        lock(manga.id).withLock {
            val path = ensure(manga.id, dao.getManga(manga.id)?.coverLocalPath, thumbnailUrl, ownCoverId)
            dao.upsertManga(manga.copy(coverLocalPath = path))
        }
    }

    /**
     * Brings the saved cover of a downloaded manga up to the one in use. Without network when
     * it already is, and nothing for a manga that is not downloaded.
     */
    suspend fun sync(mangaId: Int, thumbnailUrl: String?, ownCoverId: String) {
        lock(mangaId).withLock {
            try {
                val manga = dao.getManga(mangaId) ?: return
                val path = ensure(mangaId, manga.coverLocalPath, thumbnailUrl ?: manga.thumbnailUrl, ownCoverId)
                if (path != null && path != manga.coverLocalPath) dao.setCoverPath(mangaId, path)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // The next time the library loads it is tried again.
            }
        }
    }

    suspend fun sync(mangas: List<MangaCard>) {
        // One query for all: few of the library are downloaded.
        val saved = dao.getAllMangas().associateBy({ it.id }, { it.coverLocalPath })
        for (manga in mangas) {
            if (manga.id in saved) sync(manga.id, manga.thumbnailUrl, ownCoverId(manga.meta))
        }
    }

    /** Own covers belong to the account that is leaving. */
    suspend fun forgetAccount() {
        for (manga in dao.getAllMangas()) {
            val path = manga.coverLocalPath ?: continue
            if (!isOwn(path)) continue
            lock(manga.id).withLock {
                File(path).delete()
                dao.setCoverPath(manga.id, null)
            }
        }
    }

    companion object {
        private const val DIR = "covers"

        private fun fileName(mangaId: Int, ownCoverId: String) =
            if (ownCoverId.isEmpty()) "$mangaId.jpg" else "$mangaId-$ownCoverId.jpg"

        private fun isOwn(path: String) = '-' in File(path).name

        /** Whether the file at [path] holds the cover in use. */
        fun isCurrent(path: String, ownCoverId: String): Boolean {
            val name = File(path).name
            return if (ownCoverId.isEmpty()) !isOwn(path) else name.endsWith("-$ownCoverId.jpg")
        }
    }
}
