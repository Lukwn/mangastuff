package com.lukwn.lectormanga.ui.auth

import android.content.Intent
import android.os.Bundle
import android.view.View
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import com.lukwn.lectormanga.BuildConfig
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.prefs.AppPrefs
import com.lukwn.lectormanga.databinding.ActivityLoginBinding
import com.lukwn.lectormanga.ui.RootActivity
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.common.readable
import kotlinx.coroutines.launch

class LoginActivity : FragmentActivity() {

    private lateinit var binding: ActivityLoginBinding
    private val container get() = (application as LectorMangaApp).container

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityLoginBinding.inflate(layoutInflater)
        setContentView(binding.root)
        WindowInsetsHelper.applyEdgeToEdge(
            activity = this,
            root = binding.root,
            includeIme = true,
        )

        binding.inputServerUrl.setText(container.prefs.serverUrl)
        binding.inputUsername.setText(container.prefs.username.orEmpty())

        binding.btnLogin.setOnClickListener { submit() }
        binding.btnOffline.setOnClickListener {
            container.prefs.offlineMode = true
            container.prefs.setAuthRequired(false)
            startActivity(Intent(this, RootActivity::class.java))
            finish()
        }
    }

    private fun submit() {
        val serverUrl = AppPrefs.normalizeServerUrl(binding.inputServerUrl.text?.toString().orEmpty())
        val username = binding.inputUsername.text?.toString()?.trim().orEmpty()
        val password = binding.inputPassword.text?.toString().orEmpty()

        if (serverUrl.isEmpty()) {
            showError(getString(R.string.login_error_server))
            return
        }
        if (serverUrl.startsWith("http://") && !BuildConfig.DEBUG) {
            showError(getString(R.string.login_error_https))
            return
        }
        if (username.isEmpty() || password.isEmpty()) {
            showError(getString(R.string.login_error_empty))
            return
        }

        binding.errorText.visibility = View.GONE
        binding.btnLogin.isEnabled = false
        binding.progress.visibility = View.VISIBLE

        lifecycleScope.launch {
            try {
                val tokens = container.suwayomiApi.login(username, password, baseUrlOverride = serverUrl)
                if (tokens.accessToken.isBlank() || tokens.refreshToken.isBlank()) {
                    throw IllegalStateException("El servidor no devolvió tokens de sesión.")
                }
                container.forgetPreviousAccount(username)
                container.prefs.serverUrl = serverUrl
                container.prefs.setTokens(tokens.accessToken, tokens.refreshToken, username)
                // What could not be sent while the session was expired.
                container.progress.resumeSync()
                startActivity(Intent(this@LoginActivity, RootActivity::class.java))
                finish()
            } catch (t: Throwable) {
                showError(t.readable())
            } finally {
                binding.btnLogin.isEnabled = true
                binding.progress.visibility = View.GONE
            }
        }
    }

    private fun showError(msg: String) {
        binding.errorText.text = msg
        binding.errorText.visibility = View.VISIBLE
    }
}
