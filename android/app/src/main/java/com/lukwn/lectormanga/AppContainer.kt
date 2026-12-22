package com.lukwn.lectormanga

import android.content.Context
import android.net.ConnectivityManager
import com.lukwn.lectormanga.data.db.AppDatabase
import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.download.LocalDownloadManager
import com.lukwn.lectormanga.data.download.LocalLibraryImporter
import com.lukwn.lectormanga.data.download.ReadingDownloads
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.data.network.SuwayomiApi
import com.lukwn.lectormanga.data.network.SuwayomiGraphQlClient
import com.lukwn.lectormanga.data.network.SuwayomiHttpClient
import com.lukwn.lectormanga.data.notify.NewChaptersChecker
import com.lukwn.lectormanga.data.notify.NewChaptersNotifier
import com.lukwn.lectormanga.data.prefs.AppPrefs
import com.lukwn.lectormanga.data.progress.ProgressRepository
import com.lukwn.lectormanga.data.storage.CoverStore
import com.lukwn.lectormanga.data.storage.SafStorageManager
import com.lukwn.lectormanga.data.update.AppUpdater
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

class AppContainer(context: Context) {
    val prefs = AppPrefs(context)
    val db = AppDatabase.build(context)
    val httpClient = SuwayomiHttpClient(prefs)
    val graphQlClient = SuwayomiGraphQlClient(prefs, httpClient)
    val suwayomiApi = SuwayomiApi(prefs, graphQlClient)
    val aniListApi = AniListApi(httpClient.plainClient)
    val safStorage = SafStorageManager(context, prefs)
    val downloadManager = LocalDownloadManager(context, db, safStorage)

    /** Work that must outlive the screen that started it (saving progress, scanning files). */
    val appScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    val progress = ProgressRepository(db, suwayomiApi, appScope, downloadManager::scheduleProgressSync)
    private val connectivity = context.getSystemService(ConnectivityManager::class.java)
    val readingDownloads = ReadingDownloads(prefs, suwayomiApi, db, safStorage, downloadManager, appScope) {
        connectivity.isActiveNetworkMetered
    }
    val covers = CoverStore(context, httpClient.authClient, suwayomiApi::resolveUrl)
    val libraryImporter = LocalLibraryImporter(db, safStorage, suwayomiApi, progress, covers, prefs, appScope)
    val recommendations =
        RecommendationRepository(suwayomiApi, aniListApi, File(context.cacheDir, "recommendations.json"), appScope)
    val newChaptersChecker = NewChaptersChecker(suwayomiApi, prefs)
    val newChaptersNotifier = NewChaptersNotifier(context, suwayomiApi::resolveUrl)
    val appUpdater = AppUpdater(context, httpClient.plainClient)
}
