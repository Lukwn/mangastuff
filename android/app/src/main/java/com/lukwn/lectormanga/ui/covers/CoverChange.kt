package com.lukwn.lectormanga.ui.covers

import android.app.Activity
import android.content.Intent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.ui.widget.NoticeBar
import kotlinx.coroutines.async
import kotlinx.coroutines.launch

/**
 * Opens the cover picker and, back from it, offers to undo what it saved. Create it as a property
 * of the screen; what that shows follows `CoverRepository.changes`.
 */
class CoverChange(private val activity: FragmentActivity, private val notice: () -> NoticeBar) {

    private val launcher = activity.registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val data = result.data
        if (result.resultCode != Activity.RESULT_OK || data == null) return@registerForActivityResult
        val mangaId = data.getIntExtra(CoverActivity.EXTRA_MANGA_ID, 0)
        val previous = data.getStringExtra(CoverActivity.EXTRA_PREVIOUS) ?: return@registerForActivityResult
        notice().show(
            activity.getString(R.string.cover_changed),
            actionLabel = activity.getString(R.string.action_undo),
            onAction = { undo(mangaId, previous) },
            autoHide = true,
        )
    }

    fun open(mangaId: Int, title: String, clipId: String? = null) {
        val intent: Intent = CoverActivity.createIntent(activity, mangaId, title, clipId)
        launcher.launch(intent)
    }

    private fun undo(mangaId: Int, previous: String) {
        val container = (activity.application as LectorMangaApp).container
        // Written even if the screen goes away.
        val writing = container.appScope.async { runCatching { container.ownCovers.write(mangaId, previous) } }
        activity.lifecycleScope.launch {
            if (writing.await().isFailure) {
                notice().show(activity.getString(R.string.cover_undo_failed), autoHide = true)
            }
        }
    }
}
