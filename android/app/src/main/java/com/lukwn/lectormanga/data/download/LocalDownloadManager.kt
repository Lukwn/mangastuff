package com.lukwn.lectormanga.data.download

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.lukwn.lectormanga.data.db.AppDatabase
import com.lukwn.lectormanga.data.db.DownloadTaskEntity
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.prefs.AppPrefs
import com.lukwn.lectormanga.data.storage.SafStorageManager
import com.lukwn.lectormanga.ui.reader.ReaderPageSource
import java.io.File
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class LocalDownloadManager(
    private val context: Context,
    private val db: AppDatabase,
    private val safStorage: SafStorageManager,
    private val prefs: AppPrefs,
) {
    private val workManager get() = WorkManager.getInstance(context)

    /** How many were added: those already downloaded or in the queue are skipped. */
    suspend fun enqueueChapters(
        mangaId: Int,
        mangaTitle: String,
        mangaThumbnailUrl: String?,
        chapters: List<Chapter>,
    ): Int = withContext(Dispatchers.IO) {
        if (chapters.isEmpty()) return@withContext 0
        // Adding again a chapter that is already in the queue would restart its download.
        val existingLocalIds = db.localLibraryDao().getChaptersForManga(mangaId).map { it.id }.toSet() +
            db.downloadDao().getActiveChapterIds()
        val tasks = chapters
            .filter { it.id !in existingLocalIds }
            .map { ch ->
                DownloadTaskEntity(
                    chapterId = ch.id,
                    mangaId = mangaId,
                    mangaTitle = mangaTitle,
                    mangaThumbnailUrl = mangaThumbnailUrl,
                    chapterName = ch.name,
                    chapterNumber = ch.chapterNumber,
                    sourceOrder = ch.sourceOrder,
                    scanlator = ch.scanlator,
                    uploadDateMs = ch.uploadDate?.toLongOrNull() ?: 0L,
                    status = DownloadTaskEntity.STATUS_QUEUED,
                )
            }
        if (tasks.isEmpty()) return@withContext 0
        db.downloadDao().upsertAll(tasks)
        startWorker()
        tasks.size
    }

    suspend fun cancelChapter(chapterId: Int) = withContext(Dispatchers.IO) {
        db.downloadDao().delete(chapterId)
    }

    suspend fun cancelAll() = withContext(Dispatchers.IO) {
        workManager.cancelUniqueWork(ChapterDownloadWorker.WORK_NAME)
        db.downloadDao().clearAll()
    }

    suspend fun retryFailed() = withContext(Dispatchers.IO) {
        db.downloadDao().retryFailed()
        startWorker()
    }

    suspend fun deleteLocalChapter(chapterId: Int) = withContext(Dispatchers.IO) {
        val local = db.localLibraryDao().getChapter(chapterId) ?: return@withContext
        safStorage.deleteCbz(local.cbzUri)
        db.localLibraryDao().deleteChapter(chapterId)
        val remaining = db.localLibraryDao().countChaptersForManga(local.mangaId)
        if (remaining == 0) {
            val manga = db.localLibraryDao().getManga(local.mangaId)
            manga?.coverLocalPath?.let { runCatching { File(it).delete() } }
            db.localLibraryDao().deleteManga(local.mangaId)
        }
        // Clear any temp extracted window cache for this chapter.
        ReaderPageSource.deleteLocalWindows(context, chapterId)
    }

    suspend fun deleteLocalManga(mangaId: Int) = withContext(Dispatchers.IO) {
        val chapters = db.localLibraryDao().getChaptersForManga(mangaId)
        for (ch in chapters) {
            safStorage.deleteCbz(ch.cbzUri)
            ReaderPageSource.deleteLocalWindows(context, ch.id)
        }
        val manga = db.localLibraryDao().getManga(mangaId)
        manga?.coverLocalPath?.let { runCatching { File(it).delete() } }
        db.localLibraryDao().deleteChaptersForManga(mangaId)
        db.localLibraryDao().deleteManga(mangaId)
    }

    /** Removes DB entries whose .cbz files were deleted externally (e.g., SD card removed/cleaned). */
    suspend fun verifyLocalChapters(): Int = withContext(Dispatchers.IO) {
        val all = db.localLibraryDao().getAllChapters()
        var removed = 0
        for (ch in all) {
            if (!safStorage.exists(ch.cbzUri)) {
                db.localLibraryDao().deleteChapter(ch.id)
                removed++
                if (db.localLibraryDao().countChaptersForManga(ch.mangaId) == 0) {
                    val manga = db.localLibraryDao().getManga(ch.mangaId)
                    manga?.coverLocalPath?.let { runCatching { File(it).delete() } }
                    db.localLibraryDao().deleteManga(ch.mangaId)
                }
            }
        }
        removed
    }

    fun scheduleProgressSync() {
        val req = OneTimeWorkRequestBuilder<ProgressSyncWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        // REPLACE: do not wait for the backoff of a previous attempt.
        workManager.enqueueUniqueWork(ProgressSyncWorker.WORK_NAME, ExistingWorkPolicy.REPLACE, req)
    }

    fun scheduleClipSync() {
        val req = OneTimeWorkRequestBuilder<ClipSyncWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        workManager.enqueueUniqueWork(ClipSyncWorker.WORK_NAME, ExistingWorkPolicy.REPLACE, req)
    }

    /** Continues a queue left behind by a previous session. */
    suspend fun resumeQueue() {
        if (db.downloadDao().getActiveChapterIds().isNotEmpty()) startWorker()
    }

    /** Puts the new choice of network in force on what is already queued. */
    suspend fun networkSettingChanged() {
        if (db.downloadDao().getActiveChapterIds().isNotEmpty()) startWorker(ExistingWorkPolicy.REPLACE)
    }

    // Not KEEP: a worker that has just found the queue empty would ignore new chapters.
    private fun startWorker(policy: ExistingWorkPolicy = ExistingWorkPolicy.APPEND_OR_REPLACE) {
        val network = if (prefs.downloadWifiOnly) NetworkType.UNMETERED else NetworkType.CONNECTED
        val req = OneTimeWorkRequestBuilder<ChapterDownloadWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(network).build())
            // Losing the network often must not leave the queue waiting for hours.
            .setBackoffCriteria(BackoffPolicy.LINEAR, 10, TimeUnit.SECONDS)
            .build()
        workManager.enqueueUniqueWork(ChapterDownloadWorker.WORK_NAME, policy, req)
    }
}
