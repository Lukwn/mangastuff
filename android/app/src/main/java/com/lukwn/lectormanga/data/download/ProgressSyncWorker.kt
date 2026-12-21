package com.lukwn.lectormanga.data.download

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.data.network.GraphQlException

class ProgressSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    private val container get() = (applicationContext as LectorMangaApp).container

    override suspend fun doWork(): Result {
        val dao = container.db.pendingProgressDao()
        val api = container.suwayomiApi
        val pending = dao.getAll()
        if (pending.isEmpty()) return Result.success()

        var needsRetry = false
        for (item in pending) {
            try {
                api.updateChapterProgress(
                    id = item.chapterId,
                    lastPageRead = item.lastPageRead,
                    isRead = if (item.isRead) true else null,
                )
                dao.deleteIfOlderOrEqual(item.chapterId, item.updatedAt)
            } catch (e: GraphQlException) {
                if (e.isUnauthorized) return Result.retry()
                needsRetry = true
            } catch (_: Throwable) {
                needsRetry = true
            }
        }
        return if (needsRetry) Result.retry() else Result.success()
    }

    companion object {
        const val WORK_NAME = "progress_sync"
    }
}
