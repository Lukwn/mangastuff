package com.lukwn.lectormanga.data.download

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.lukwn.lectormanga.LectorMangaApp

class ProgressSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val progress = (applicationContext as LectorMangaApp).container.progress
        return if (progress.syncPending()) Result.retry() else Result.success()
    }

    companion object {
        const val WORK_NAME = "progress_sync"
    }
}
