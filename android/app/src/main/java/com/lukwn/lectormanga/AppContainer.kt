package com.lukwn.lectormanga

import android.content.Context
import com.lukwn.lectormanga.data.db.AppDatabase
import com.lukwn.lectormanga.data.download.LocalDownloadManager
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.data.network.SuwayomiApi
import com.lukwn.lectormanga.data.network.SuwayomiGraphQlClient
import com.lukwn.lectormanga.data.network.SuwayomiHttpClient
import com.lukwn.lectormanga.data.prefs.AppPrefs
import com.lukwn.lectormanga.data.storage.SafStorageManager
import com.lukwn.lectormanga.data.update.AppUpdater

class AppContainer(context: Context) {
    val prefs = AppPrefs(context)
    val db = AppDatabase.build(context)
    val httpClient = SuwayomiHttpClient(prefs)
    val graphQlClient = SuwayomiGraphQlClient(prefs, httpClient)
    val suwayomiApi = SuwayomiApi(prefs, graphQlClient)
    val aniListApi = AniListApi(httpClient.plainClient)
    val safStorage = SafStorageManager(context, prefs)
    val downloadManager = LocalDownloadManager(context, db, safStorage)
    val appUpdater = AppUpdater(context, httpClient.plainClient)
}
