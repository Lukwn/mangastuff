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
import com.lukwn.lectormanga.data.covers.ownCoverId
import com.lukwn.lectormanga.data.db.DownloadTaskEntity
import com.lukwn.lectormanga.data.db.LocalChapterEntity
import com.lukwn.lectormanga.data.storage.CbzChapter
import com.lukwn.lectormanga.data.storage.CbzManga
import com.lukwn.lectormanga.data.storage.CbzMetadata
import com.lukwn.lectormanga.data.storage.SanitizeFilename
import com.lukwn.lectormanga.ui.common.readable
import java.io.IOException
import java.util.zip.ZipOutputStream
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.Request

class ChapterDownloadWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    private val container get() = (applicationContext as LectorMangaApp).container

    // A replaced worker may still be deleting its unfinished file, which has the same name.
    override suspend fun doWork(): Result = running.withLock { downloadQueue() }

    private suspend fun downloadQueue(): Result {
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
            } catch (_: ChapterRemovedException) {
                // Only this chapter was cancelled: go on with the rest of the queue.
            } catch (ce: CancellationException) {
                // Stopped by the system (e.g. connection lost): the task stays as DOWNLOADING
                // and goes back to the queue when WorkManager runs the worker again.
                throw ce
            } catch (t: Throwable) {
                if (isStopped) throw CancellationException("Worker stopped")
                if (t is IOException && lostNetwork()) {
                    downloadDao.updateProgress(task.chapterId, DownloadTaskEntity.STATUS_QUEUED, 0, 0, null)
                    return Result.retry()
                }
                downloadDao.updateProgress(
                    task.chapterId,
                    DownloadTaskEntity.STATUS_FAILED,
                    task.downloadedPages,
                    task.totalPages,
                    t.readable(),
                )
            }
        }
        return Result.success()
    }

    /** A request can fail a moment before the system says the network is gone. */
    private suspend fun lostNetwork(): Boolean {
        delay(NETWORK_SETTLE_MS)
        if (isStopped) throw CancellationException("Worker stopped")
        return !container.downloadNetwork.canDownload(container.prefs.downloadWifiOnly)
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

        val existingManga = libraryDao.getManga(task.mangaId)
        val detail = runCatching { api.manga(task.mangaId) }.getOrNull()
        val manga = detail?.let(CbzManga::from)
            ?: existingManga?.toCbzManga()
            ?: CbzManga(id = task.mangaId, title = task.mangaTitle, thumbnailUrl = task.mangaThumbnailUrl)
        val metadata = CbzMetadata(
            manga = manga,
            chapter = CbzChapter(
                id = task.chapterId,
                name = task.chapterName,
                chapterNumber = task.chapterNumber,
                sourceOrder = task.sourceOrder,
                scanlator = task.scanlator,
                uploadDateMs = task.uploadDateMs,
            ),
        )

        val created = storage.createChapterCbzStream(task.mangaTitle, task.chapterName, task.chapterId)
        var succeeded = false
        try {
            ZipOutputStream(created.outputStream).use { zipOut ->
                var completed = 0
                // Download in pairs to keep peak memory small on 2 GB RAM devices.
                for (chunkStart in pageUrls.indices step 2) {
                    if (isStopped) throw CancellationException("Worker stopped")
                    if (downloadDao.getTask(task.chapterId) == null) throw ChapterRemovedException()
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
                // Lets the app recognise the file after being reinstalled.
                storage.writeStoredEntry(zipOut, CbzMetadata.ENTRY_NAME, metadata.encode())
                zipOut.finish()
            }
            if (downloadDao.getTask(task.chapterId) == null) throw ChapterRemovedException()

            // Manga metadata and cover in Room for offline browsing.
            container.covers.save(
                manga.toEntity(null),
                manga.thumbnailUrl ?: task.mangaThumbnailUrl,
                detail?.let { ownCoverId(it.meta) },
            )

            val sizeBytes = created.document.length().coerceAtLeast(0L)
            // Stopped halfway, the file would be deleted after being recorded.
            withContext(NonCancellable) {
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
            }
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

    /** The user removed this chapter from the queue while it was being downloaded. */
    private class ChapterRemovedException : Exception()

    companion object {
        const val WORK_NAME = "chapter_downloads"
        private const val NETWORK_SETTLE_MS = 1_000L
        private val running = Mutex()
        private const val CHANNEL_ID = "downloads"
        private const val NOTIFICATION_ID = 4201
    }
}
