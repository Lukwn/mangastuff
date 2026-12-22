package com.lukwn.lectormanga.ui

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.fragment.app.Fragment
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.notify.NewChaptersWorker
import com.lukwn.lectormanga.databinding.ActivityMainBinding
import com.lukwn.lectormanga.ui.auth.LoginActivity
import com.lukwn.lectormanga.ui.browse.BrowseFragment
import com.lukwn.lectormanga.ui.common.UpdateDialogHelper
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.downloads.DownloadsFragment
import com.lukwn.lectormanga.ui.home.HomeFragment
import com.lukwn.lectormanga.ui.library.LibraryFragment
import com.lukwn.lectormanga.ui.settings.SettingsFragment
import kotlinx.coroutines.launch

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private val container get() = (application as LectorMangaApp).container

    private var currentTabId: Int = R.id.nav_home

    // Denied or not, the worker checks it each time; it can be changed in Settings.
    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val prefs = container.prefs
        if (!prefs.hasTokens() && !prefs.offlineMode) {
            openLogin()
            return
        }

        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)
        WindowInsetsHelper.applyEdgeToEdge(
            activity = this,
            root = binding.root,
            topView = binding.root,
            bottomView = binding.bottomNav ?: binding.root,
        )

        val onSelect: (Int) -> Boolean = { id ->
            if (id != currentTabId) {
                currentTabId = id
                showTab(id)
            }
            true
        }

        binding.bottomNav?.setOnItemSelectedListener { onSelect(it.itemId) }
        binding.navRail?.setOnItemSelectedListener { onSelect(it.itemId) }

        currentTabId = savedInstanceState?.getInt(KEY_TAB) ?: R.id.nav_home
        if (savedInstanceState == null) {
            showTab(currentTabId)
        }
        binding.bottomNav?.selectedItemId = currentTabId
        binding.navRail?.selectedItemId = currentTabId

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                container.prefs.authRequired.collect { required ->
                    if (required && !container.prefs.offlineMode) {
                        openLogin()
                    }
                }
            }
        }

        setUpNewChapterNotifications()
        maybeCheckForUpdatesSilently()
    }

    private fun setUpNewChapterNotifications() {
        val prefs = container.prefs
        NewChaptersWorker.schedule(this, prefs.notifyNewChapters)
        if (!prefs.notifyNewChapters || prefs.notificationPermissionAsked) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !container.newChaptersNotifier.isAllowed()) {
            prefs.notificationPermissionAsked = true
            notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    private fun maybeCheckForUpdatesSilently() {
        val prefs = container.prefs
        if (prefs.offlineMode) return
        val now = System.currentTimeMillis()
        if (now - prefs.lastUpdateCheckMs < AUTO_UPDATE_INTERVAL_MS) return

        lifecycleScope.launch {
            val release = runCatching { container.appUpdater.checkLatestRelease() }.getOrNull() ?: return@launch
            prefs.lastUpdateCheckMs = System.currentTimeMillis()
            if (container.appUpdater.isUpdateAvailable(release) && prefs.dismissedUpdateTag != release.tagName) {
                UpdateDialogHelper.showUpdateDialog(
                    activity = this@MainActivity,
                    scope = lifecycleScope,
                    updater = container.appUpdater,
                    prefs = prefs,
                    release = release,
                    allowDismissTag = true,
                )
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putInt(KEY_TAB, currentTabId)
    }

    fun switchToTab(tabId: Int) {
        currentTabId = tabId
        binding.bottomNav?.selectedItemId = tabId
        binding.navRail?.selectedItemId = tabId
        showTab(tabId)
    }

    private fun showTab(tabId: Int) {
        val fragment: Fragment = when (tabId) {
            R.id.nav_library -> LibraryFragment()
            R.id.nav_browse -> BrowseFragment()
            R.id.nav_downloads -> DownloadsFragment()
            R.id.nav_settings -> SettingsFragment()
            else -> HomeFragment()
        }
        supportFragmentManager.beginTransaction()
            .replace(R.id.fragment_container, fragment)
            .commit()
    }

    private fun openLogin() {
        startActivity(Intent(this, LoginActivity::class.java))
        finish()
    }

    companion object {
        private const val KEY_TAB = "active_tab"
        private const val AUTO_UPDATE_INTERVAL_MS = 6L * 60L * 60L * 1000L
    }
}
