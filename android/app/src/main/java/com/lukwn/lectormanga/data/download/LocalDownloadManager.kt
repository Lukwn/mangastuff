package com.lukwn.lectormanga.data.download

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.lukwn.lectormanga.data.db.AppDatabase
import com.lukwn.lectormanga.data.db.DownloadTaskEntity
import com.lukwn.lectormanga.data.db.PendingProgressEntity
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.storage.SafStorageManager
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class LocalDownloadManager(
    private val context: Context,
    private val db: AppDatabase,
    private val safStorage: SafStorageManager,
) {
    private val workManager get() = WorkManager.getInstance(context)

    suspend fun enqueueChapters(
        mangaId: Int,
        mangaTitle: String,
        mangaThumbnailUrl: String?,
        chapters: List<Chapter>,
    ) = withContext(Dispatchers.IO) {
        if (chapters.isEmpty()) return@withContext
        val existingLocalIds = db.localLibraryDao().getChaptersForManga(mangaId).map { it.id }.toSet()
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
        if (tasks.isEmpty()) return@withContext
        db.downloadDao().upsertAll(tasks)
        startWorker()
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
        File(context.cacheDir, "cbz_window/$chapterId").deleteRecursively()
    }

    suspend fun deleteLocalManga(mangaId: Int) = withContext(Dispatchers.IO) {
        val chapters = db.localLibraryDao().getChaptersForManga(mangaId)
        for (ch in chapters) {
            safStorage.deleteCbz(ch.cbzUri)
            File(context.cacheDir, "cbz_window/${ch.id}").deleteRecursively()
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

    suspend fun queueProgressSync(chapterId: Int, mangaId: Int, lastPageRead: Int, isRead: Boolean) =
        withContext(Dispatchers.IO) {
            db.pendingProgressDao().upsert(
                PendingProgressEntity(
                    chapterId = chapterId,
                    mangaId = mangaId,
                    lastPageRead = lastPageRead,
                    isRead = isRead,
                    updatedAt = System.currentTimeMillis(),
                ),
            )
            val req = OneTimeWorkRequestBuilder<ProgressSyncWorker>()
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            workManager.enqueueUniqueWork(ProgressSyncWorker.WORK_NAME, ExistingWorkPolicy.REPLACE, req)
        }

    private fun startWorker() {
        val req = OneTimeWorkRequestBuilder<ChapterDownloadWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        workManager.enqueueUniqueWork(ChapterDownloadWorker.WORK_NAME, ExistingWorkPolicy.KEEP, req)
    }
}
