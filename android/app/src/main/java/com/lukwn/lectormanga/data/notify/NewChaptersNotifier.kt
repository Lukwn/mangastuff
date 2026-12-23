package com.lukwn.lectormanga.data.notify

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.drawable.BitmapDrawable
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.TaskStackBuilder
import coil.imageLoader
import coil.request.ImageRequest
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.ui.RootActivity
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity

/** One notification per manga, grouped. Tapping one opens the manga. */
class NewChaptersNotifier(
    private val context: Context,
    private val resolveUrl: (String?) -> String?,
    private val accentColor: () -> Int,
) {
    private val manager = NotificationManagerCompat.from(context)

    fun isAllowed(): Boolean = manager.areNotificationsEnabled()

    @SuppressLint("MissingPermission") // isAllowed()
    suspend fun show(news: List<MangaNews>) {
        if (news.isEmpty() || !isAllowed()) return
        createChannel()
        for (item in news.take(MAX_NOTIFICATIONS)) {
            manager.notify(TAG, item.manga.id, build(item, loadCover(item)))
        }
        manager.notify(TAG, SUMMARY_ID, buildSummary(news))
    }

    /** The user has already opened this manga. */
    fun dismiss(mangaId: Int) = manager.cancel(TAG, mangaId)

    fun dismissAll() {
        context.getSystemService(NotificationManager::class.java).activeNotifications
            .filter { it.tag == TAG }
            .forEach { manager.cancel(TAG, it.id) }
    }

    private fun build(news: MangaNews, cover: Bitmap?): Notification {
        // A batch says how many there are to read, not which ones have just come out.
        val names = if (news.gathered > 0) emptyList() else news.chapterNames
        val text = if (news.gathered > 0) {
            context.getString(R.string.new_chapters_ready, news.gathered)
        } else if (names.size == 1) {
            names.first()
        } else {
            context.resources.getQuantityString(R.plurals.new_chapters_count, names.size, names.size)
        }
        val style = NotificationCompat.InboxStyle()
        names.take(MAX_LINES).forEach(style::addLine)
        val open = MangaDetailActivity.createIntent(
            context,
            news.manga.id,
            news.manga.title,
            resolveUrl(news.manga.cover),
        )
        return base()
            .setContentTitle(news.manga.title)
            .setContentText(text)
            .setLargeIcon(cover)
            .setStyle(style.takeIf { names.size > 1 })
            .setContentIntent(pendingIntent(news.manga.id, open))
            .build()
    }

    private fun buildSummary(news: List<MangaNews>): Notification {
        val style = NotificationCompat.InboxStyle()
        news.take(MAX_LINES).forEach { style.addLine(it.manga.title) }
        return base()
            .setContentTitle(context.getString(R.string.new_chapters_title))
            .setContentText(news.joinToString { it.manga.title })
            .setStyle(style)
            .setGroupSummary(true)
            .setContentIntent(pendingIntent(SUMMARY_ID, null))
            .build()
    }

    private fun base() = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(R.drawable.ic_book)
        .setColor(accentColor())
        .setGroup(TAG)
        .setAutoCancel(true)
        .setOnlyAlertOnce(true)

    /** Back from the manga goes to the start screen, not out of the app. */
    private fun pendingIntent(requestCode: Int, open: Intent?): PendingIntent? =
        TaskStackBuilder.create(context)
            .addNextIntent(Intent(context, RootActivity::class.java))
            .apply { if (open != null) addNextIntent(open) }
            .getPendingIntent(requestCode, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    private suspend fun loadCover(news: MangaNews): Bitmap? = runCatching {
        val request = ImageRequest.Builder(context)
            .data(resolveUrl(news.manga.cover) ?: return null)
            .size(COVER_PX)
            .allowHardware(false)
            .build()
        (context.imageLoader.execute(request).drawable as? BitmapDrawable)?.bitmap
    }.getOrNull()

    private fun createChannel() {
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_ID,
                context.getString(R.string.new_chapters_title),
                NotificationManager.IMPORTANCE_DEFAULT,
            ),
        )
    }

    private companion object {
        const val CHANNEL_ID = "new_chapters"
        const val TAG = "new_chapters"

        /** Manga ids are positive. */
        const val SUMMARY_ID = 0
        const val MAX_NOTIFICATIONS = 8
        const val MAX_LINES = 5
        const val COVER_PX = 256
    }
}
