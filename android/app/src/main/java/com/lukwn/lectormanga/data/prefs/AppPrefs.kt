package com.lukwn.lectormanga.data.prefs

import android.content.Context
import android.content.SharedPreferences
import com.lukwn.lectormanga.data.network.SuwayomiAuth
import com.lukwn.lectormanga.ui.common.Accent
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class AppPrefs(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private val json = Json { ignoreUnknownKeys = true }

    private val _authRequired = MutableStateFlow(false)
    val authRequired: StateFlow<Boolean> = _authRequired.asStateFlow()

    var serverUrl: String
        get() = normalizeServerUrl(prefs.getString(KEY_SERVER_URL, null).orEmpty())
        set(value) {
            val url = normalizeServerUrl(value)
            // Another server has its own chapters: what counts as new starts again.
            if (url != serverUrl) newChaptersSince = 0L
            prefs.edit().putString(KEY_SERVER_URL, url).apply()
        }

    var accessToken: String?
        get() = prefs.getString(KEY_ACCESS_TOKEN, null)?.takeIf { it.isNotBlank() }
        private set(value) {
            prefs.edit().putString(KEY_ACCESS_TOKEN, value).apply()
        }

    var refreshToken: String?
        get() = prefs.getString(KEY_REFRESH_TOKEN, null)?.takeIf { it.isNotBlank() }
        set(value) {
            prefs.edit().putString(KEY_REFRESH_TOKEN, value).apply()
        }

    var username: String?
        get() = prefs.getString(KEY_USERNAME, null)?.takeIf { it.isNotBlank() }
        set(value) {
            prefs.edit().putString(KEY_USERNAME, value).apply()
        }

    /** From the stored token: the server rejects it anyway, this only hides what would fail. */
    val canDownloadOnServer: Boolean
        get() = SuwayomiAuth.can(accessToken, "DOWNLOAD_CHAPTERS")

    var offlineMode: Boolean
        get() = prefs.getBoolean(KEY_OFFLINE_MODE, false)
        set(value) {
            prefs.edit().putBoolean(KEY_OFFLINE_MODE, value).apply()
        }

    var downloadTreeUri: String?
        get() = prefs.getString(KEY_DOWNLOAD_TREE_URI, null)?.takeIf { it.isNotBlank() }
        set(value) {
            prefs.edit().putString(KEY_DOWNLOAD_TREE_URI, value).apply()
        }

    var downloadTreeLabel: String?
        get() = prefs.getString(KEY_DOWNLOAD_TREE_LABEL, null)?.takeIf { it.isNotBlank() }
        set(value) {
            prefs.edit().putString(KEY_DOWNLOAD_TREE_LABEL, value).apply()
        }

    /** Last folder whose `.cbz` files were all checked against the local library. */
    var importedTreeUri: String?
        get() = prefs.getString(KEY_IMPORTED_TREE_URI, null)
        set(value) {
            prefs.edit().putString(KEY_IMPORTED_TREE_URI, value).apply()
        }

    var accent: Accent
        get() = Accent.fromId(prefs.getString(KEY_ACCENT, null))
        set(value) {
            prefs.edit().putString(KEY_ACCENT, value.id).apply()
        }

    var homeOrigin: String
        get() = prefs.getString(KEY_HOME_ORIGIN, "ALL") ?: "ALL"
        set(value) {
            prefs.edit().putString(KEY_HOME_ORIGIN, value).apply()
        }

    var librarySort: String
        get() = prefs.getString(KEY_LIBRARY_SORT, "LAST_READ") ?: "LAST_READ"
        set(value) {
            prefs.edit().putString(KEY_LIBRARY_SORT, value).apply()
        }

    var librarySortAsc: Boolean
        get() = prefs.getBoolean(KEY_LIBRARY_SORT_ASC, false)
        set(value) {
            prefs.edit().putBoolean(KEY_LIBRARY_SORT_ASC, value).apply()
        }

    var libraryUnreadOnly: Boolean
        get() = prefs.getBoolean(KEY_LIBRARY_UNREAD_ONLY, false)
        set(value) {
            prefs.edit().putBoolean(KEY_LIBRARY_UNREAD_ONLY, value).apply()
        }

    var libraryDownloadedOnly: Boolean
        get() = prefs.getBoolean(KEY_LIBRARY_DOWNLOADED_ONLY, false)
        set(value) {
            prefs.edit().putBoolean(KEY_LIBRARY_DOWNLOADED_ONLY, value).apply()
        }

    var pinnedSourceIds: Set<String>
        get() = prefs.getStringSet(KEY_PINNED_SOURCES, emptySet())?.toSet() ?: emptySet()
        set(value) {
            prefs.edit().putStringSet(KEY_PINNED_SOURCES, value).apply()
        }

    var selectedLanguages: Set<String>
        get() = prefs.getStringSet(KEY_SELECTED_LANGS, emptySet())?.toSet() ?: emptySet()
        set(value) {
            prefs.edit().putStringSet(KEY_SELECTED_LANGS, value).apply()
        }

    /** Language in which the global search asks the sites that have several. Null: the device's. */
    var searchLanguage: String?
        get() = prefs.getString(KEY_SEARCH_LANG, null)
        set(value) {
            prefs.edit().putString(KEY_SEARCH_LANG, value).apply()
        }

    var mangaNewestFirst: Boolean
        get() = prefs.getBoolean(KEY_MANGA_NEWEST_FIRST, true)
        set(value) {
            prefs.edit().putBoolean(KEY_MANGA_NEWEST_FIRST, value).apply()
        }

    var mangaHideRead: Boolean
        get() = prefs.getBoolean(KEY_MANGA_HIDE_READ, false)
        set(value) {
            prefs.edit().putBoolean(KEY_MANGA_HIDE_READ, value).apply()
        }

    /** Whether a manga with volumes opens by them. */
    var mangaByVolume: Boolean
        get() = prefs.getBoolean(KEY_MANGA_BY_VOLUME, true)
        set(value) {
            prefs.edit().putBoolean(KEY_MANGA_BY_VOLUME, value).apply()
        }

    var notifyNewChapters: Boolean
        get() = prefs.getBoolean(KEY_NOTIFY_NEW_CHAPTERS, true)
        set(value) {
            prefs.edit().putBoolean(KEY_NOTIFY_NEW_CHAPTERS, value).apply()
            // Turned on again later: do not announce everything found meanwhile.
            if (!value) newChaptersSince = 0L
        }

    /** Server time (seconds) of the last chapter already checked, 0 before the first check. */
    var newChaptersSince: Long
        get() = prefs.getLong(KEY_NEW_CHAPTERS_SINCE, 0L)
        set(value) {
            prefs.edit().putLong(KEY_NEW_CHAPTERS_SINCE, value).apply()
        }

    /** Unread chapters queued on opening one, 0 for none. */
    var downloadAhead: Int
        get() = prefs.getInt(KEY_DOWNLOAD_AHEAD, 0)
        set(value) {
            prefs.edit().putInt(KEY_DOWNLOAD_AHEAD, value).apply()
        }

    var deleteReadDownloads: Boolean
        get() = prefs.getBoolean(KEY_DELETE_READ_DOWNLOADS, false)
        set(value) {
            prefs.edit().putBoolean(KEY_DELETE_READ_DOWNLOADS, value).apply()
        }

    /** Downloads to this device wait for an unmetered network. */
    var downloadWifiOnly: Boolean
        get() = prefs.getBoolean(KEY_DOWNLOAD_WIFI_ONLY, true)
        set(value) {
            prefs.edit().putBoolean(KEY_DOWNLOAD_WIFI_ONLY, value).apply()
        }

    var notificationPermissionAsked: Boolean
        get() = prefs.getBoolean(KEY_NOTIFICATION_PERMISSION_ASKED, false)
        set(value) {
            prefs.edit().putBoolean(KEY_NOTIFICATION_PERMISSION_ASKED, value).apply()
        }

    var lastUpdateCheckMs: Long
        get() = prefs.getLong(KEY_LAST_UPDATE_CHECK_MS, 0L)
        set(value) {
            prefs.edit().putLong(KEY_LAST_UPDATE_CHECK_MS, value).apply()
        }

    var dismissedUpdateTag: String?
        get() = prefs.getString(KEY_DISMISSED_UPDATE_TAG, null)?.takeIf { it.isNotBlank() }
        set(value) {
            prefs.edit().putString(KEY_DISMISSED_UPDATE_TAG, value).apply()
        }

    var readerSettings: ReaderSettingsState
        get() {
            val raw = prefs.getString(KEY_READER_SETTINGS, null) ?: return ReaderSettingsState()
            return runCatching { json.decodeFromString<ReaderSettingsState>(raw) }
                .getOrElse { ReaderSettingsState() }
        }
        set(value) {
            prefs.edit().putString(KEY_READER_SETTINGS, json.encodeToString(value)).apply()
        }

    fun setTokens(accessToken: String, refreshToken: String, username: String? = null) {
        val editor = prefs.edit()
            .putString(KEY_ACCESS_TOKEN, accessToken)
            .putString(KEY_REFRESH_TOKEN, refreshToken)
            .putBoolean(KEY_OFFLINE_MODE, false)
        if (!username.isNullOrBlank()) {
            editor.putString(KEY_USERNAME, username)
        }
        editor.apply()
        _authRequired.value = false
    }

    fun updateAccessToken(token: String) {
        prefs.edit()
            .putString(KEY_ACCESS_TOKEN, token)
            .apply()
        _authRequired.value = false
    }

    fun setAuthRequired(required: Boolean) {
        _authRequired.value = required
    }

    fun clearAuth() {
        prefs.edit()
            .remove(KEY_ACCESS_TOKEN)
            .remove(KEY_REFRESH_TOKEN)
            .apply()
    }

    fun hasTokens(): Boolean = !accessToken.isNullOrBlank() || !refreshToken.isNullOrBlank()

    fun effectiveReaderSettings(mangaId: Int): EffectiveReaderSettings {
        val state = readerSettings
        val override = state.mangaOverrides[mangaId]
        return EffectiveReaderSettings(
            mode = override?.mode ?: state.defaults.mode,
            direction = override?.direction ?: state.defaults.direction,
            fit = override?.fit ?: state.defaults.fit,
            singleCover = override?.singleCover ?: state.defaults.singleCover,
            trimMargins = override?.trimMargins ?: state.defaults.trimMargins,
            zoomWide = override?.zoomWide ?: state.defaults.zoomWide,
            preloadAhead = state.preloadAhead.coerceIn(1, 5),
            tapZones = state.tapZones,
            keepScreenOn = state.keepScreenOn,
            volumeKeysNav = state.volumeKeysNav,
            invertVolumeKeys = state.invertVolumeKeys,
            pageTransitions = state.pageTransitions,
            background = state.background,
            showPageNumber = state.showPageNumber,
            dimOverlayPercent = state.dimOverlayPercent.coerceIn(0, 70),
            cascadeGapDp = state.cascadeGapDp.coerceIn(0, 24),
            orientationLock = state.orientationLock,
        )
    }

    companion object {
        private const val PREFS_NAME = "lector_manga_prefs"
        private const val KEY_SERVER_URL = "server_url"
        private const val KEY_ACCESS_TOKEN = "access_token"
        private const val KEY_REFRESH_TOKEN = "refresh_token"
        private const val KEY_USERNAME = "username"
        private const val KEY_OFFLINE_MODE = "offline_mode"
        private const val KEY_DOWNLOAD_TREE_URI = "download_tree_uri"
        private const val KEY_DOWNLOAD_TREE_LABEL = "download_tree_label"
        private const val KEY_IMPORTED_TREE_URI = "imported_tree_uri"
        private const val KEY_ACCENT = "accent"
        private const val KEY_HOME_ORIGIN = "home_origin"
        private const val KEY_LIBRARY_SORT = "library_sort"
        private const val KEY_LIBRARY_SORT_ASC = "library_sort_asc"
        private const val KEY_LIBRARY_UNREAD_ONLY = "library_unread_only"
        private const val KEY_LIBRARY_DOWNLOADED_ONLY = "library_downloaded_only"
        private const val KEY_PINNED_SOURCES = "pinned_sources"
        private const val KEY_SELECTED_LANGS = "selected_langs"
        private const val KEY_SEARCH_LANG = "search_lang"
        private const val KEY_MANGA_NEWEST_FIRST = "manga_newest_first"
        private const val KEY_MANGA_HIDE_READ = "manga_hide_read"
        private const val KEY_MANGA_BY_VOLUME = "manga_by_volume"
        private const val KEY_READER_SETTINGS = "reader_settings"
        private const val KEY_NOTIFY_NEW_CHAPTERS = "notify_new_chapters"
        private const val KEY_NEW_CHAPTERS_SINCE = "new_chapters_since"
        private const val KEY_NOTIFICATION_PERMISSION_ASKED = "notification_permission_asked"
        private const val KEY_DOWNLOAD_AHEAD = "download_ahead"
        private const val KEY_DELETE_READ_DOWNLOADS = "delete_read_downloads"
        private const val KEY_DOWNLOAD_WIFI_ONLY = "download_wifi_only"
        private const val KEY_LAST_UPDATE_CHECK_MS = "last_update_check_ms"
        private const val KEY_DISMISSED_UPDATE_TAG = "dismissed_update_tag"

        /** Without trailing slash and with a scheme (HTTPS unless given); empty if blank. */
        fun normalizeServerUrl(raw: String): String {
            val trimmed = raw.trim().trimEnd('/')
            return if (trimmed.isEmpty() || "://" in trimmed) trimmed else "https://$trimmed"
        }
    }
}
