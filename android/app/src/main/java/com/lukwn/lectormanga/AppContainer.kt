package com.lukwn.lectormanga

import android.content.Context
import com.lukwn.lectormanga.data.clips.ClipRepository
import com.lukwn.lectormanga.data.clips.ClipsApi
import com.lukwn.lectormanga.data.clips.ClipsHttp
import com.lukwn.lectormanga.data.covers.CoverRepository
import com.lukwn.lectormanga.data.covers.CoversApi
import com.lukwn.lectormanga.data.db.AppDatabase
import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.download.DownloadNetwork
import com.lukwn.lectormanga.data.download.LocalDownloadManager
import com.lukwn.lectormanga.data.download.LocalLibraryImporter
import com.lukwn.lectormanga.data.download.ReadingDownloads
import com.lukwn.lectormanga.data.library.BatchRepository
import com.lukwn.lectormanga.data.library.IssueRepository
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
import com.lukwn.lectormanga.ui.clips.ClipExport
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

class AppContainer(private val context: Context) {
    val prefs = AppPrefs(context)
    val db = AppDatabase.build(context)
    val httpClient = SuwayomiHttpClient(prefs)
    val graphQlClient = SuwayomiGraphQlClient(prefs, httpClient)
    val suwayomiApi = SuwayomiApi(prefs, graphQlClient)
    val aniListApi = AniListApi(httpClient.plainClient)
    val safStorage = SafStorageManager(context, prefs)
    val downloadManager = LocalDownloadManager(context, db, safStorage, prefs)
    val downloadNetwork = DownloadNetwork(context)

    /** Work that must outlive the screen that started it (saving progress, scanning files). */
    val appScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    val progress = ProgressRepository(db, suwayomiApi, appScope, downloadManager::scheduleProgressSync)
    val clips = ClipRepository(context.filesDir, ClipsApi(prefs, httpClient), prefs, appScope, downloadManager::scheduleClipSync)
    val readingDownloads = ReadingDownloads(prefs, suwayomiApi, db, safStorage, downloadManager, appScope)
    val covers = CoverStore(context, httpClient.authClient, suwayomiApi::resolveUrl, db.localLibraryDao())
    val libraryImporter = LocalLibraryImporter(db, safStorage, suwayomiApi, progress, covers, prefs, appScope)
    val recommendations =
        RecommendationRepository(suwayomiApi, aniListApi, File(context.cacheDir, "recommendations.json"), appScope)
    val ownCovers = CoverRepository(
        suwayomiApi, CoversApi(ClipsHttp(prefs, httpClient)), recommendations, aniListApi, covers, appScope,
    )
    val batches = BatchRepository(suwayomiApi)
    val issues = IssueRepository(suwayomiApi, progress, appScope)
    val newChaptersChecker = NewChaptersChecker(suwayomiApi, prefs)
    val newChaptersNotifier = NewChaptersNotifier(context, suwayomiApi::resolveUrl) { context.getColor(prefs.accent.colorRes) }
    val appUpdater = AppUpdater(context, httpClient.plainClient)

    /**
     * Call before storing the tokens of a sign-in: when it is someone else, nothing of the
     * previous account may show up in, or be sent to, the new one. Signing in again keeps it all.
     */
    suspend fun forgetPreviousAccount(newUsername: String) {
        val previous = prefs.username ?: return
        if (previous.equals(newUsername, ignoreCase = true)) return
        progress.forgetAccount()
        clips.forgetAccount()
        ClipExport.tempFile(context).delete()
        covers.forgetAccount()
        prefs.newChaptersSince = 0L
        newChaptersNotifier.dismissAll()
        recommendations.clear()
        issues.clear()
    }
}
