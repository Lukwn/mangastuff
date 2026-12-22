package com.lukwn.lectormanga.data.update

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.lukwn.lectormanga.BuildConfig
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import kotlin.coroutines.coroutineContext

data class AppReleaseInfo(
    val tagName: String,
    val versionName: String,
    val versionCode: Int?,
    val notes: String,
    val apkUrl: String,
    val apkSizeBytes: Long,
    val htmlUrl: String,
)

object UpdateVersionComparator {
    private val versionCodeRegex = Regex("""versionCode\s*[:=]\s*(\d+)""", RegexOption.IGNORE_CASE)

    fun parseVersionCodeFromBody(body: String?): Int? {
        if (body.isNullOrBlank()) return null
        return versionCodeRegex.find(body)?.groupValues?.getOrNull(1)?.toIntOrNull()
    }

    fun normalizeVersionName(raw: String): String =
        raw.trim().removePrefix("v").removePrefix("V").substringBefore('-')

    fun compareSemver(left: String, right: String): Int {
        val a = normalizeVersionName(left).split('.').map { it.toIntOrNull() ?: 0 }
        val b = normalizeVersionName(right).split('.').map { it.toIntOrNull() ?: 0 }
        val maxLen = maxOf(a.size, b.size)
        for (i in 0 until maxLen) {
            val av = a.getOrElse(i) { 0 }
            val bv = b.getOrElse(i) { 0 }
            if (av != bv) return av.compareTo(bv)
        }
        return 0
    }

    fun isNewer(
        currentVersionCode: Int,
        currentVersionName: String,
        remoteVersionCode: Int?,
        remoteVersionName: String,
    ): Boolean {
        if (remoteVersionCode != null && remoteVersionCode != currentVersionCode) {
            return remoteVersionCode > currentVersionCode
        }
        return compareSemver(remoteVersionName, currentVersionName) > 0
    }
}

class AppUpdater(
    private val context: Context,
    private val plainClient: OkHttpClient,
) {
    private val json = Json { ignoreUnknownKeys = true }

    @Serializable
    private data class GitHubRelease(
        @SerialName("tag_name") val tagName: String = "",
        val name: String = "",
        val body: String = "",
        @SerialName("html_url") val htmlUrl: String = "",
        val draft: Boolean = false,
        val prerelease: Boolean = false,
        val assets: List<GitHubAsset> = emptyList(),
    )

    @Serializable
    private data class GitHubAsset(
        val name: String = "",
        val size: Long = 0L,
        @SerialName("browser_download_url") val downloadUrl: String = "",
    )

    suspend fun checkLatestRelease(): AppReleaseInfo? = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url(LATEST_RELEASE_API_URL)
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "LectorManga-Android/${BuildConfig.VERSION_NAME}")
            .build()

        plainClient.newCall(req).execute().use { resp ->
            if (resp.code == 404) return@withContext null
            if (!resp.isSuccessful) {
                throw IOException("GitHub respondió HTTP ${resp.code}")
            }
            val bodyStr = resp.body?.string().orEmpty()
            val release = json.decodeFromString<GitHubRelease>(bodyStr)
            if (release.draft || release.tagName.isBlank()) return@withContext null

            val apkAsset = release.assets.firstOrNull {
                it.name.endsWith(".apk", ignoreCase = true) && it.name.contains("release", ignoreCase = true)
            } ?: release.assets.firstOrNull {
                it.name.endsWith(".apk", ignoreCase = true)
            } ?: return@withContext null

            val cleanNotes = release.body
                .replace(Regex("""<!--.*?-->""", RegexOption.DOT_MATCHES_ALL), "")
                .trim()

            AppReleaseInfo(
                tagName = release.tagName,
                versionName = UpdateVersionComparator.normalizeVersionName(release.tagName),
                versionCode = UpdateVersionComparator.parseVersionCodeFromBody(release.body),
                notes = cleanNotes,
                apkUrl = apkAsset.downloadUrl,
                apkSizeBytes = apkAsset.size,
                htmlUrl = release.htmlUrl,
            )
        }
    }

    fun isUpdateAvailable(release: AppReleaseInfo): Boolean =
        UpdateVersionComparator.isNewer(
            currentVersionCode = BuildConfig.VERSION_CODE,
            currentVersionName = BuildConfig.VERSION_NAME,
            remoteVersionCode = release.versionCode,
            remoteVersionName = release.versionName,
        )

    suspend fun downloadApk(
        release: AppReleaseInfo,
        onProgress: (downloadedBytes: Long, totalBytes: Long) -> Unit,
    ): File = withContext(Dispatchers.IO) {
        val dir = File(context.cacheDir, "updates").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }

        val partFile = File(dir, "lector-manga-update.apk.part")
        val targetFile = File(dir, "lector-manga-update.apk")

        val req = Request.Builder()
            .url(release.apkUrl)
            .header("User-Agent", "LectorManga-Android/${BuildConfig.VERSION_NAME}")
            .build()

        plainClient.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                throw IOException("Error al descargar APK (HTTP ${resp.code})")
            }
            val body = resp.body ?: throw IOException("Respuesta vacía al descargar APK")
            val total = body.contentLength().takeIf { it > 0L } ?: release.apkSizeBytes

            body.byteStream().use { input ->
                FileOutputStream(partFile).use { output ->
                    val buffer = ByteArray(16 * 1024)
                    var downloaded = 0L
                    var lastReported = 0L
                    while (true) {
                        coroutineContext.ensureActive()
                        val read = input.read(buffer)
                        if (read < 0) break
                        output.write(buffer, 0, read)
                        downloaded += read
                        if (downloaded - lastReported >= 64 * 1024 || downloaded == total) {
                            lastReported = downloaded
                            onProgress(downloaded, total)
                        }
                    }
                    output.flush()
                }
            }
        }

        if (!partFile.renameTo(targetFile)) {
            partFile.copyTo(targetFile, overwrite = true)
            partFile.delete()
        }
        targetFile
    }

    fun canInstallPackages(): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }

    fun openUnknownSourcesSettings(activity: Activity) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val intent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}"),
            )
            activity.startActivity(intent)
        }
    }

    fun launchInstall(activity: Activity, apkFile: File) {
        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile,
        )
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        activity.startActivity(intent)
    }

    companion object {
        const val LATEST_RELEASE_API_URL =
            "https://api.github.com/repos/Lukwn/mangastuff/releases/latest"
    }
}
