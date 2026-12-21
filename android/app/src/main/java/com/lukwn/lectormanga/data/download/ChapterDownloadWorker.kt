package com.lukwn.lectormanga.data.download

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.db.DownloadTaskEntity
import com.lukwn.lectormanga.data.db.LocalChapterEntity
import com.lukwn.lectormanga.data.db.LocalMangaEntity
import com.lukwn.lectormanga.data.storage.SanitizeFilename
import java.io.File
import java.io.IOException
import java.util.zip.ZipOutputStream
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.Request

class ChapterDownloadWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    private val container get() = (applicationContext as LectorMangaApp).container
    private val json = Json { ignoreUnknownKeys = true }

    override suspend fun doWork(): Result {
        ensureNotificationChannel()
        val downloadDao = container.db.downloadDao()
        downloadDao.resetStaleDownloading()

        while (!isStopped) {
            val task = downloadDao.getNextQueued() ?: break
            try {
                setForegroundSafe(
                    buildForegroundInfo(
                        title = task.mangaTitle,
                        text = task.chapterName,
                        progress = 0,
                        max = 0,
                    ),
                )
                downloadChapter(task)
            } catch (ce: CancellationException) {
                downloadDao.updateProgress(
                    task.chapterId,
                    DownloadTaskEntity.STATUS_CANCELLED,
                    task.downloadedPages,
                    task.totalPages,
                    null,
                )
                throw ce
            } catch (t: Throwable) {
                downloadDao.updateProgress(
                    task.chapterId,
                    DownloadTaskEntity.STATUS_FAILED,
                    task.downloadedPages,
                    task.totalPages,
                    t.message ?: "Error al descargar",
                )
            }
        }
        return Result.success()
    }

    private suspend fun downloadChapter(task: DownloadTaskEntity) = withContext(Dispatchers.IO) {
        val downloadDao = container.db.downloadDao()
        val libraryDao = container.db.localLibraryDao()
        val storage = container.safStorage
        val api = container.suwayomiApi

        if (!storage.hasValidDownloadFolder()) {
            throw IOException("Carpeta de descargas no configurada o sin permisos.")
        }

        downloadDao.updateProgress(task.chapterId, DownloadTaskEntity.STATUS_DOWNLOADING, 0, 0, null)

        val pagesResult = api.fetchChapterPages(task.chapterId)
        val pageUrls = pagesResult.pages.mapNotNull { api.resolveUrl(it) }
        if (pageUrls.isEmpty()) {
            throw IOException("El capítulo no devolvió páginas.")
        }

        downloadDao.updateProgress(task.chapterId, DownloadTaskEntity.STATUS_DOWNLOADING, 0, pageUrls.size, null)

        val created = storage.createChapterCbzStream(task.mangaTitle, task.chapterName, task.chapterId)
        var succeeded = false
        try {
            ZipOutputStream(created.outputStream).use { zipOut ->
                var completed = 0
                // Download in pairs to keep peak memory small on 2 GB RAM devices.
                for (chunkStart in pageUrls.indices step 2) {
                    if (isStopped || downloadDao.getTask(task.chapterId) == null) {
                        throw CancellationException("Download cancelled")
                    }
                    val chunkIndices = (chunkStart until minOf(chunkStart + 2, pageUrls.size)).toList()
                    val downloaded = coroutineScope {
                        chunkIndices.map { pageIdx ->
                            async(Dispatchers.IO) {
                                val url = pageUrls[pageIdx]
                                val bytes = downloadBytesWithRetry(url)
                                val ext = SanitizeFilename.guessImageExtension(url)
                                val name = "%03d.%s".format(pageIdx + 1, ext)
                                Pair(name, bytes)
                            }
                        }.awaitAll()
                    }
                    for ((entryName, bytes) in downloaded) {
                        storage.writeStoredEntry(zipOut, entryName, bytes)
                        completed++
                    }
                    downloadDao.updateProgress(
                        task.chapterId,
                        DownloadTaskEntity.STATUS_DOWNLOADING,
                        completed,
                        pageUrls.size,
                        null,
                    )
                    setForegroundSafe(
                        buildForegroundInfo(
                            title = task.mangaTitle,
                            text = "${task.chapterName} · $completed / ${pageUrls.size}",
                            progress = completed,
                            max = pageUrls.size,
                        ),
                    )
                }
                zipOut.finish()
            }

            // Ensure manga metadata and local cover exist in Room for offline browsing.
            val existingManga = libraryDao.getManga(task.mangaId)
            val coverPath = existingManga?.coverLocalPath?.takeIf { File(it).exists() }
                ?: cacheCoverLocally(task.mangaId, task.mangaThumbnailUrl)

            val detail = runCatching { api.manga(task.mangaId) }.getOrNull()
            libraryDao.upsertManga(
                LocalMangaEntity(
                    id = task.mangaId,
                    title = detail?.title ?: task.mangaTitle,
                    thumbnailUrl = detail?.thumbnailUrl ?: task.mangaThumbnailUrl,
                    coverLocalPath = coverPath,
                    sourceId = detail?.sourceId ?: existingManga?.sourceId.orEmpty(),
                    sourceName = detail?.source?.displayName ?: existingManga?.sourceName,
                    author = detail?.author ?: existingManga?.author,
                    artist = detail?.artist ?: existingManga?.artist,
                    status = detail?.status ?: existingManga?.status,
                    description = detail?.description ?: existingManga?.description,
                    genresJson = if (detail != null) json.encodeToString(detail.genre) else (existingManga?.genresJson ?: "[]"),
                    inLibrary = detail?.inLibrary ?: (existingManga?.inLibrary == true),
                    updatedAt = System.currentTimeMillis(),
                ),
            )

            val sizeBytes = created.document.length().coerceAtLeast(0L)
            libraryDao.upsertChapter(
                LocalChapterEntity(
                    id = task.chapterId,
                    mangaId = task.mangaId,
                    name = task.chapterName,
                    chapterNumber = task.chapterNumber,
                    sourceOrder = task.sourceOrder,
                    scanlator = task.scanlator,
                    uploadDateMs = task.uploadDateMs,
                    pageCount = pageUrls.size,
                    cbzUri = created.document.uri.toString(),
                    cbzFileName = created.fileName,
                    cbzSizeBytes = sizeBytes,
                    downloadedAt = System.currentTimeMillis(),
                    lastPageRead = pagesResult.chapter?.lastPageRead ?: 0,
                    isRead = pagesResult.chapter?.isRead == true,
                ),
            )

            downloadDao.delete(task.chapterId)
            succeeded = true
        } finally {
            if (!succeeded) {
                runCatching { created.document.delete() }
            }
        }
    }

    private fun downloadBytesWithRetry(url: String): ByteArray {
        var lastError: Throwable? = null
        repeat(2) { attempt ->
            try {
                val req = Request.Builder().url(url).get().build()
                container.httpClient.authClient.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) throw IOException("HTTP ${res.code} al descargar página")
                    val bytes = res.body?.bytes() ?: throw IOException("Respuesta vacía al descargar página")
                    if (bytes.isEmpty()) throw IOException("Página vacía")
                    return bytes
                }
            } catch (t: Throwable) {
                lastError = t
                if (attempt == 0) Thread.sleep(400)
            }
        }
        throw lastError ?: IOException("Error al descargar página")
    }

    private fun cacheCoverLocally(mangaId: Int, rawThumbUrl: String?): String? {
        val url = container.suwayomiApi.resolveUrl(rawThumbUrl) ?: return null
        return runCatching {
            val coversDir = File(applicationContext.filesDir, "covers").apply { mkdirs() }
            val dest = File(coversDir, "$mangaId.jpg")
            val req = Request.Builder().url(url).get().build()
            container.httpClient.authClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return null
                val bytes = res.body?.bytes() ?: return null
                dest.writeBytes(bytes)
                dest.absolutePath
            }
        }.getOrNull()
    }

    private suspend fun setForegroundSafe(info: ForegroundInfo) {
        runCatching { setForeground(info) }
    }

    private fun buildForegroundInfo(title: String, text: String, progress: Int, max: Int): ForegroundInfo {
        val notification = NotificationCompat.Builder(applicationContext, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_download)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setProgress(max, progress, max == 0)
            .build()
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(NOTIFICATION_ID, notification)
        }
    }

    private fun ensureNotificationChannel() {
        val mgr = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (mgr.getNotificationChannel(CHANNEL_ID) == null) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                applicationContext.getString(R.string.downloads_notification_channel),
                NotificationManager.IMPORTANCE_LOW,
            )
            mgr.createNotificationChannel(channel)
        }
    }

    companion object {
        const val WORK_NAME = "chapter_downloads"
        private const val CHANNEL_ID = "downloads"
        private const val NOTIFICATION_ID = 4201
    }
}
