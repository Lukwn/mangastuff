package com.lukwn.lectormanga

import android.app.Activity
import android.app.ActivityManager
import android.app.Application
import android.os.Bundle
import coil.ImageLoader
import coil.ImageLoaderFactory
import coil.disk.DiskCache
import coil.memory.MemoryCache
import com.lukwn.lectormanga.ui.common.LauncherIcon
import com.lukwn.lectormanga.ui.reader.ReaderPageSource
import java.io.File
import kotlinx.coroutines.launch

class LectorMangaApp : Application(), ImageLoaderFactory {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
        registerActivityLifecycleCallbacks(AccentCallbacks())
        // Listed now, before any reader opens one of its own.
        val staleWindows = ReaderPageSource.windows(this)
        container.appScope.launch { staleWindows.forEach { it.deleteRecursively() } }
        container.appScope.launch {
            container.downloadManager.resumeQueue()
            container.progress.resumeSync()
            container.clips.resume()
        }
    }

    /** Gives every activity the chosen accent, and the launcher its icon once the app is left. */
    private inner class AccentCallbacks : ActivityLifecycleCallbacks {
        private var started = 0

        // Runs inside Activity.onCreate, before any view is inflated.
        override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {
            val overlay = container.prefs.accent.overlay
            if (overlay != 0) activity.theme.applyStyle(overlay, true)
        }

        override fun onActivityStarted(activity: Activity) {
            started++
        }

        override fun onActivityStopped(activity: Activity) {
            started--
            // Not on choosing the colour: disabling the entry the app was opened from may close it.
            if (started > 0 || activity.isChangingConfigurations || isWaitingForAnotherApp()) return
            container.appScope.launch {
                runCatching { LauncherIcon.sync(this@LectorMangaApp, container.prefs.accent) }
            }
        }

        /** A screen of the system over ours (the folder picker, for one) comes back here: not left yet. */
        private fun isWaitingForAnotherApp(): Boolean =
            getSystemService(ActivityManager::class.java).appTasks.any { task ->
                val top = runCatching { task.taskInfo.topActivity }.getOrNull()
                top != null && top.packageName != packageName
            }

        override fun onActivityResumed(activity: Activity) = Unit

        override fun onActivityPaused(activity: Activity) = Unit

        override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit

        override fun onActivityDestroyed(activity: Activity) = Unit
    }

    override fun newImageLoader(): ImageLoader {
        // Strict memory cap tailored for 2 GB RAM (Samsung SM-T580).
        return ImageLoader.Builder(this)
            .okHttpClient(container.httpClient.authClient)
            .memoryCache {
                MemoryCache.Builder(this)
                    .maxSizePercent(0.15)
                    .build()
            }
            .diskCache {
                DiskCache.Builder()
                    .directory(File(cacheDir, "coil_cache"))
                    .maxSizeBytes(80L * 1024 * 1024)
                    .build()
            }
            .allowRgb565(true)
            .respectCacheHeaders(false)
            .crossfade(120)
            .build()
    }
}
