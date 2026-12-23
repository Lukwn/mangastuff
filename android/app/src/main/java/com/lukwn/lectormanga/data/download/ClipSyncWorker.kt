package com.lukwn.lectormanga.data.download

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.lukwn.lectormanga.LectorMangaApp

class ClipSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val clips = (applicationContext as LectorMangaApp).container.clips
        return if (clips.uploadPending()) Result.retry() else Result.success()
    }

    companion object {
        const val WORK_NAME = "clip_sync"
    }
}
