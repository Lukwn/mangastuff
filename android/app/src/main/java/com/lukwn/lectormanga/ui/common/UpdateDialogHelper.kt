package com.lukwn.lectormanga.ui.common

import android.app.Activity
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.lifecycle.LifecycleCoroutineScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.lukwn.lectormanga.BuildConfig
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.prefs.AppPrefs
import com.lukwn.lectormanga.data.update.AppReleaseInfo
import com.lukwn.lectormanga.data.update.AppUpdater
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

object UpdateDialogHelper {

    fun showUpdateDialog(
        activity: Activity,
        scope: LifecycleCoroutineScope,
        updater: AppUpdater,
        prefs: AppPrefs,
        release: AppReleaseInfo,
        allowDismissTag: Boolean,
    ) {
        if (activity.isFinishing || activity.isDestroyed) return

        val sizeText = if (release.apkSizeBytes > 0L) " (${FormatUtils.formatBytes(release.apkSizeBytes)})" else ""
        val message = buildString {
            append("Nueva versión disponible: v${release.versionName}$sizeText\n")
            append("Versión instalada: v${BuildConfig.VERSION_NAME}")
            if (release.notes.isNotBlank()) {
                append("\n\n")
                append(release.notes.take(800))
            }
        }

        val builder = MaterialAlertDialogBuilder(activity)
            .setTitle(R.string.update_available_title)
            .setMessage(message)
            .setPositiveButton(R.string.update_download_install) { _, _ ->
                startDownloadAndInstall(activity, scope, updater, release)
            }
            .setNegativeButton(R.string.update_later, null)

        if (allowDismissTag) {
            builder.setNeutralButton(R.string.update_skip_version) { _, _ ->
                prefs.dismissedUpdateTag = release.tagName
            }
        }
        builder.show()
    }

    private fun startDownloadAndInstall(
        activity: Activity,
        scope: LifecycleCoroutineScope,
        updater: AppUpdater,
        release: AppReleaseInfo,
    ) {
        if (!updater.canInstallPackages()) {
            MaterialAlertDialogBuilder(activity)
                .setTitle(R.string.update_permission_title)
                .setMessage(R.string.update_permission_message)
                .setPositiveButton(R.string.update_open_settings) { _, _ ->
                    updater.openUnknownSourcesSettings(activity)
                }
                .setNegativeButton(R.string.action_cancel, null)
                .show()
            return
        }

        val container = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(56, 28, 56, 12)
        }
        val statusLabel = TextView(activity).apply {
            text = "Descargando v${release.versionName}…"
            setTextColor(activity.getColor(R.color.text_primary))
            textSize = 14f
        }
        val progressBar = ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = true
            max = 100
        }
        container.addView(statusLabel)
        container.addView(progressBar)

        var downloadJob: Job? = null
        val dialog = MaterialAlertDialogBuilder(activity)
            .setTitle(R.string.update_downloading_title)
            .setView(container)
            .setCancelable(false)
            .setNegativeButton(R.string.action_cancel) { d, _ ->
                downloadJob?.cancel()
                d.dismiss()
            }
            .show()

        downloadJob = scope.launch {
            try {
                val apkFile = updater.downloadApk(release) { downloaded, total ->
                    scope.launch(Dispatchers.Main) {
                        if (!dialog.isShowing) return@launch
                        if (total > 0L) {
                            val pct = ((downloaded * 100L) / total).toInt().coerceIn(0, 100)
                            progressBar.isIndeterminate = false
                            progressBar.progress = pct
                            statusLabel.text =
                                "Descargando v${release.versionName}… $pct% (${FormatUtils.formatBytes(downloaded)} / ${FormatUtils.formatBytes(total)})"
                        } else {
                            statusLabel.text = "Descargando v${release.versionName}… ${FormatUtils.formatBytes(downloaded)}"
                        }
                    }
                }
                withContext(Dispatchers.Main) {
                    if (dialog.isShowing) dialog.dismiss()
                    if (!activity.isFinishing && !activity.isDestroyed) {
                        updater.launchInstall(activity, apkFile)
                    }
                }
            } catch (_: CancellationException) {
                // User cancelled.
            } catch (err: Throwable) {
                withContext(Dispatchers.Main) {
                    if (dialog.isShowing) dialog.dismiss()
                    Toast.makeText(activity, "Error al descargar: ${err.message}", Toast.LENGTH_LONG).show()
                }
            }
        }
    }
}
