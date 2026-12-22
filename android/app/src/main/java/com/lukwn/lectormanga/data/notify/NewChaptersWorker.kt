package com.lukwn.lectormanga.data.notify

import android.content.Context
import android.util.Log
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.lukwn.lectormanga.LectorMangaApp
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException

class NewChaptersWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val container = (applicationContext as LectorMangaApp).container
        val prefs = container.prefs
        if (!prefs.notifyNewChapters || !prefs.hasTokens() || prefs.offlineMode) return Result.success()
        if (!container.newChaptersNotifier.isAllowed()) {
            // Allowed again later: start from then, not with everything missed meanwhile.
            prefs.newChaptersSince = 0L
            return Result.success()
        }
        try {
            container.newChaptersNotifier.show(container.newChaptersChecker.check())
        } catch (ce: CancellationException) {
            throw ce
        } catch (e: Exception) {
            // Server down or session expired: the next run asks for the same period again.
            Log.w("NewChapters", "Check failed", e)
        }
        return Result.success()
    }

    companion object {
        const val WORK_NAME = "new_chapters"
        private const val INTERVAL_HOURS = 3L

        /** Starts or stops the periodic check, as chosen in Settings. */
        fun schedule(context: Context, enabled: Boolean) {
            val workManager = WorkManager.getInstance(context)
            if (!enabled) {
                workManager.cancelUniqueWork(WORK_NAME)
                return
            }
            val request = PeriodicWorkRequestBuilder<NewChaptersWorker>(INTERVAL_HOURS, TimeUnit.HOURS)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            workManager.enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, request)
        }
    }
}
