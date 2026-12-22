package com.lukwn.lectormanga

import android.app.Application
import coil.ImageLoader
import coil.ImageLoaderFactory
import coil.disk.DiskCache
import coil.memory.MemoryCache
import java.io.File
import kotlinx.coroutines.launch

class LectorMangaApp : Application(), ImageLoaderFactory {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
        container.appScope.launch {
            container.downloadManager.resumeQueue()
            container.progress.resumeSync()
        }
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
