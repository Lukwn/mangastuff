package com.lukwn.lectormanga.ui.settings

import android.Manifest
import android.content.Intent
import android.os.Build
import android.graphics.Typeface
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.fragment.app.Fragment
import androidx.lifecycle.lifecycleScope
import coil.Coil
import com.lukwn.lectormanga.BuildConfig
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.notify.NewChaptersWorker
import com.lukwn.lectormanga.databinding.FragmentSettingsBinding
import com.lukwn.lectormanga.ui.auth.LoginActivity
import com.lukwn.lectormanga.ui.common.Dialogs
import com.lukwn.lectormanga.ui.common.ImportMessages
import com.lukwn.lectormanga.ui.common.UpdateDialogHelper
import com.lukwn.lectormanga.ui.common.readable
import com.lukwn.lectormanga.ui.reader.ReaderSettingsSheet
import java.io.File
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

class SettingsFragment : Fragment() {

    private var _binding: FragmentSettingsBinding? = null
    private val binding get() = _binding!!
    private val container get() = (requireActivity().application as LectorMangaApp).container

    private val folderPicker = registerForActivityResult(
        ActivityResultContracts.OpenDocumentTree(),
    ) { uri ->
        if (uri == null) return@registerForActivityResult
        runCatching { container.safStorage.persistTreePermission(uri) }
            .onSuccess { label ->
                binding.folderText.text = label
                Toast.makeText(requireContext(), "Carpeta actualizada", Toast.LENGTH_SHORT).show()
                val appContext = requireContext().applicationContext
                container.libraryImporter.start { ImportMessages.show(appContext, it, quiet = true) }
            }
            .onFailure { err ->
                Toast.makeText(requireContext(), "Error: ${err.readable()}", Toast.LENGTH_LONG).show()
            }
    }

    private val notificationPermission = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        // Android stops asking after two refusals: only its own settings can change it then.
        if (!granted && _binding != null) openNotificationSettings()
    }

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = FragmentSettingsBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        refreshLabels()

        binding.accentBar.selected = container.prefs.accent
        binding.accentBar.onSelect = { accent ->
            container.prefs.accent = accent
            // The theme is read when the screen is created.
            requireActivity().recreate()
        }

        binding.btnChangeFolder.setOnClickListener { folderPicker.launch(null) }
        binding.btnVerifyFiles.setOnClickListener {
            // With the microSD out every file looks deleted: do not forget the whole library.
            if (!container.safStorage.hasValidDownloadFolder()) {
                Toast.makeText(requireContext(), R.string.downloads_folder_unavailable, Toast.LENGTH_LONG).show()
                return@setOnClickListener
            }
            viewLifecycleOwner.lifecycleScope.launch {
                val removed = container.downloadManager.verifyLocalChapters()
                Toast.makeText(
                    requireContext(),
                    if (removed == 0) "Todos los archivos locales están correctos" else "Limpiados $removed registro(s) sin archivo",
                    Toast.LENGTH_SHORT,
                ).show()
                val appContext = requireContext().applicationContext
                container.libraryImporter.start { ImportMessages.show(appContext, it, quiet = true) }
            }
        }

        binding.switchWifiOnly.isChecked = container.prefs.downloadWifiOnly
        binding.switchWifiOnly.setOnCheckedChangeListener { _, checked ->
            container.prefs.downloadWifiOnly = checked
            container.appScope.launch { container.downloadManager.networkSettingChanged() }
        }

        binding.switchNewChapters.setOnCheckedChangeListener { _, checked ->
            if (checked == isNotifying()) return@setOnCheckedChangeListener
            container.prefs.notifyNewChapters = checked
            NewChaptersWorker.schedule(requireContext(), checked)
            if (checked && !container.newChaptersNotifier.isAllowed()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                } else {
                    openNotificationSettings()
                }
            }
        }

        binding.btnDownloadAhead.setOnClickListener { showDownloadAheadDialog() }
        binding.switchDeleteRead.isChecked = container.prefs.deleteReadDownloads
        binding.switchDeleteRead.setOnCheckedChangeListener { _, checked ->
            container.prefs.deleteReadDownloads = checked
        }

        binding.btnChangePassword.setOnClickListener { showChangePasswordDialog() }
        binding.btnLogout.setOnClickListener { logout() }

        binding.btnReaderDefaults.setOnClickListener {
            ReaderSettingsSheet.newInstance(mangaId = -1)
                .show(childFragmentManager, "reader_defaults")
        }

        binding.btnCheckUpdate.setOnClickListener { checkForUpdates() }

        binding.btnClearCache.setOnClickListener {
            Coil.imageLoader(requireContext()).memoryCache?.clear()
            Coil.imageLoader(requireContext()).diskCache?.clear()
            File(requireContext().cacheDir, "reader_cache").deleteRecursively()
            File(requireContext().cacheDir, "cbz_window").deleteRecursively()
            Toast.makeText(requireContext(), "Caché temporal limpiada (tus .cbz siguen intactos)", Toast.LENGTH_SHORT).show()
        }

        viewLifecycleOwner.lifecycleScope.launch {
            val about = runCatching { container.suwayomiApi.aboutServer() }.getOrNull()
            if (_binding != null && about != null) {
                binding.versionText.text = "App v${BuildConfig.VERSION_NAME} · ${about.name} ${about.version}"
            }
        }
    }

    override fun onResume() {
        super.onResume()
        // It may have been allowed or blocked in the system settings.
        binding.switchNewChapters.isChecked = isNotifying()
    }

    private fun isNotifying(): Boolean =
        container.prefs.notifyNewChapters && container.newChaptersNotifier.isAllowed()

    private fun openNotificationSettings() {
        startActivity(
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, requireContext().packageName),
        )
    }

    private fun logout() {
        binding.btnLogout.isEnabled = false
        viewLifecycleOwner.lifecycleScope.launch {
            // Last chance to send it with this session. Waiting for the job, not running it here:
            // a request on its way cannot be cancelled and would outlast the limit.
            val sync = container.appScope.launch { container.progress.syncPending() }
            withTimeoutOrNull(LOGOUT_SYNC_MS) { sync.join() }
            sync.cancel()
            container.prefs.clearAuth()
            container.prefs.offlineMode = false
            startActivity(Intent(requireContext(), LoginActivity::class.java))
            requireActivity().finish()
        }
    }

    private fun showDownloadAheadDialog() {
        Dialogs.builder(requireContext())
            .setTitle(R.string.settings_download_ahead_title)
            .setSingleChoiceItems(
                DOWNLOAD_AHEAD.map(::downloadAheadName).toTypedArray(),
                DOWNLOAD_AHEAD.indexOf(container.prefs.downloadAhead),
            ) { dialog, which ->
                container.prefs.downloadAhead = DOWNLOAD_AHEAD[which]
                dialog.dismiss()
                showDownloadAhead()
            }
            .setNegativeButton(R.string.action_close, null)
            .show()
    }

    private fun showDownloadAhead() {
        binding.btnDownloadAhead.text =
            getString(R.string.settings_download_ahead, downloadAheadName(container.prefs.downloadAhead))
    }

    private fun downloadAheadName(count: Int): String =
        if (count == 0) getString(R.string.settings_download_ahead_off) else count.toString()

    private fun refreshLabels() {
        showDownloadAhead()
        val label = container.safStorage.getTreeLabel()
        binding.folderText.text = if (container.safStorage.hasValidDownloadFolder() && !label.isNullOrBlank()) {
            label
        } else {
            getString(R.string.downloads_folder_unset)
        }
        val user = container.prefs.username ?: "Sin sesión"
        val mode = if (container.prefs.offlineMode) " (modo sin conexión)" else ""
        binding.serverInfoText.text = "${container.prefs.serverUrl}\nUsuario: $user$mode"
        binding.versionText.text = "App v${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"
    }

    private fun checkForUpdates() {
        val btn = binding.btnCheckUpdate
        btn.isEnabled = false
        btn.text = "Comprobando…"
        viewLifecycleOwner.lifecycleScope.launch {
            runCatching { container.appUpdater.checkLatestRelease() }
                .onSuccess { release ->
                    if (_binding == null) return@onSuccess
                    container.prefs.lastUpdateCheckMs = System.currentTimeMillis()
                    when {
                        release == null -> {
                            Toast.makeText(requireContext(), R.string.update_none_published, Toast.LENGTH_SHORT).show()
                        }
                        container.appUpdater.isUpdateAvailable(release) -> {
                            UpdateDialogHelper.showUpdateDialog(
                                activity = requireActivity(),
                                scope = viewLifecycleOwner.lifecycleScope,
                                updater = container.appUpdater,
                                prefs = container.prefs,
                                release = release,
                                allowDismissTag = false,
                            )
                        }
                        else -> {
                            Toast.makeText(
                                requireContext(),
                                "${getString(R.string.update_up_to_date)} (v${BuildConfig.VERSION_NAME})",
                                Toast.LENGTH_SHORT,
                            ).show()
                        }
                    }
                }
                .onFailure { err ->
                    if (_binding != null) {
                        Toast.makeText(requireContext(), "No se pudo comprobar: ${err.readable()}", Toast.LENGTH_LONG).show()
                    }
                }
            if (_binding != null) {
                btn.isEnabled = true
                btn.setText(R.string.settings_check_update)
            }
        }
    }

    private fun showChangePasswordDialog() {
        val username = container.prefs.username
        if (username.isNullOrBlank()) {
            Toast.makeText(requireContext(), "Inicia sesión primero", Toast.LENGTH_SHORT).show()
            return
        }
        val box = Dialogs.column(requireContext())
        val currentEt = Dialogs.field(requireContext()).apply {
            hint = "Contraseña actual"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            // Passwords change it to a monospaced one, too wide for the hint.
            typeface = Typeface.DEFAULT
        }
        val newEt = Dialogs.field(requireContext()).apply {
            hint = "Nueva contraseña (mín. 8 caracteres)"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            typeface = Typeface.DEFAULT
        }
        box.addView(currentEt)
        box.addView(newEt)

        Dialogs.builder(requireContext())
            .setTitle(R.string.settings_change_password)
            .setView(box)
            .setPositiveButton(R.string.action_save) { _, _ ->
                val cur = currentEt.text?.toString().orEmpty()
                val next = newEt.text?.toString().orEmpty()
                val invalid = when {
                    next.length < 8 -> R.string.password_too_short
                    // The server trims them from the administrator's one.
                    next != next.trim() -> R.string.password_outer_spaces
                    else -> null
                }
                if (invalid != null) {
                    Toast.makeText(requireContext(), invalid, Toast.LENGTH_SHORT).show()
                    return@setPositiveButton
                }
                val api = container.suwayomiApi
                // Outside the screen: leaving between the change and the new sign-in would end the session.
                val change = container.appScope.async { runCatching { api.changeOwnPassword(username, cur, next) } }
                viewLifecycleOwner.lifecycleScope.launch {
                    change.await().onSuccess {
                        Toast.makeText(requireContext(), "Contraseña actualizada", Toast.LENGTH_SHORT).show()
                    }.onFailure { err ->
                        Toast.makeText(requireContext(), err.readable(), Toast.LENGTH_LONG).show()
                    }
                }
            }
            .setNegativeButton(R.string.action_cancel, null)
            .show()
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }

    private companion object {
        val DOWNLOAD_AHEAD = listOf(0, 1, 3, 5, 10)
        const val LOGOUT_SYNC_MS = 5_000L
    }
}
