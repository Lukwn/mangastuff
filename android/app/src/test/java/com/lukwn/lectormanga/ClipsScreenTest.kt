package com.lukwn.lectormanga

import android.app.Activity
import android.content.ContentProvider
import android.content.ContentUris
import android.content.ContentValues
import android.content.Intent
import android.database.Cursor
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.viewpager2.widget.ViewPager2
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.clips.Area
import com.lukwn.lectormanga.data.clips.ClipDraft
import com.lukwn.lectormanga.ui.clips.ClipExport
import com.lukwn.lectormanga.ui.clips.ClipRowView
import com.lukwn.lectormanga.ui.clips.ClipTile
import com.lukwn.lectormanga.ui.clips.ClipsActivity
import com.lukwn.lectormanga.ui.widget.NoticeBar
import java.io.File
import java.util.Base64
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowActivity
import org.robolectric.shadows.ShadowToast

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [26, 34], application = LectorMangaApp::class)
class ClipsScreenTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
    }

    /** Keeps the one image that is inserted. */
    class FakeGallery : ContentProvider() {
        val values = ContentValues()
        val file: File get() = File(context!!.cacheDir, "gallery-image")

        override fun onCreate() = true

        override fun insert(uri: Uri, values: ContentValues?): Uri {
            this.values.putAll(values)
            return ContentUris.withAppendedId(uri, 1)
        }

        override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor = ParcelFileDescriptor.open(
            file,
            ParcelFileDescriptor.MODE_CREATE or ParcelFileDescriptor.MODE_WRITE_ONLY,
        )

        override fun update(uri: Uri, values: ContentValues?, selection: String?, args: Array<out String>?): Int {
            this.values.putAll(values)
            return 1
        }

        override fun delete(uri: Uri, selection: String?, args: Array<out String>?) = 0

        override fun query(uri: Uri, projection: Array<out String>?, selection: String?, args: Array<out String>?, sort: String?): Cursor? = null

        override fun getType(uri: Uri): String? = null
    }

    /** Closed after each test: a download is answered by any screen that is still open. */
    private val screens = mutableListOf<ActivityController<ClipsActivity>>()

    @After
    fun tearDown() {
        screens.forEach { it.close() }
        app.container.db.closeOnceOpen()
        suwayomi.stop()
    }

    /** Narrow ones, so that three share a row and all are on screen. */
    private fun clip(id: String, mangaId: Int, title: String, image: ByteArray = ByteArray(0)) {
        val fields = buildJsonObject {
            put("mangaId", mangaId)
            put("mangaTitle", title)
            put("chapterId", 7)
            put("chapterName", "Cap. 1")
            put("page", 2)
            put("pageCount", 10)
            put(
                "area",
                buildJsonObject {
                    put("x", 0)
                    put("y", 0)
                    put("width", 1)
                    put("height", 1)
                },
            )
            put("width", 100)
            put("height", 200)
        }
        suwayomi.clips[id] = FakeSuwayomi.FakeClip(id, fields, Base64.getEncoder().encodeToString(image))
    }

    private fun open(): ClipsActivity =
        Robolectric.buildActivity(ClipsActivity::class.java, ClipsActivity.createIntent(app))
            .also { screens += it }
            .setup().visible().get()

    private fun ClipsActivity.list() = findViewById<RecyclerView>(R.id.list)

    private fun ViewGroup.children() = (0 until childCount).map { getChildAt(it) }

    private fun ClipsActivity.tiles(): List<ClipTile> = list().children()
        .filterIsInstance<ClipRowView>()
        .flatMap { it.children() }
        .filterIsInstance<ClipTile>()
        .filter { it.visibility == View.VISIBLE }

    private fun ClipsActivity.text(id: Int) = findViewById<TextView>(id)?.text?.toString().orEmpty()

    private fun ClipsActivity.shows(start: String) = list().children().any { it is TextView && it.text.startsWith(start) }

    private fun waitFor(activity: ClipsActivity, done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 10_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(activity.mainLooper).idle()
            Thread.sleep(10)
        }
        assertTrue(done())
    }

    @Test
    fun aClippingIsFilteredOpenedRemovedAndPutBack() {
        clip("a", 1, "Vagabond")
        clip("b", 1, "Vagabond")
        clip("c", 2, "Frieren")
        val activity = open()
        waitFor(activity) { activity.tiles().size == 3 }
        val chips = activity.findViewById<ViewGroup>(R.id.chips)
        assertEquals(3, chips.childCount)
        activity.list().draw(Canvas(Bitmap.createBitmap(320, 470, Bitmap.Config.ARGB_8888)))

        // Opening one further along lands on it, also once the pager has been laid out.
        val last = activity.tiles().last()
        val name = last.contentDescription.toString().substringBefore(',')
        last.performClick()
        shadowOf(activity.mainLooper).idle()
        assertEquals(2, activity.findViewById<ViewPager2>(R.id.pager).currentItem)
        assertEquals(name, activity.text(R.id.title))
        activity.findViewById<View>(R.id.btn_close).performClick()

        chips.getChildAt(2).performClick()
        waitFor(activity) { activity.tiles().size == 1 }
        assertTrue(activity.tiles().single().contentDescription.startsWith("Frieren, Cap. 1, página 3"))

        activity.tiles().single().performClick()
        val viewer = activity.findViewById<View>(R.id.viewer)
        assertEquals(View.VISIBLE, viewer.visibility)
        assertEquals("Frieren", activity.text(R.id.title))
        activity.onBackPressedDispatcher.onBackPressed()
        assertEquals(View.GONE, viewer.visibility)

        activity.tiles().single().performClick()
        activity.findViewById<View>(R.id.btn_remove).performClick()
        assertEquals(View.GONE, viewer.visibility)
        val notice = activity.findViewById<NoticeBar>(R.id.notice)
        assertEquals(View.VISIBLE, notice.visibility)
        waitFor(activity) { suwayomi.clips.getValue("c").deleted && activity.tiles().size == 2 }

        // The filter comes back with its manga.
        notice.getChildAt(1).performClick()
        waitFor(activity) { !suwayomi.clips.getValue("c").deleted && activity.tiles().size == 1 }
        assertEquals(View.GONE, notice.visibility)
    }

    /** The start of a WebP file, which is what tells its format. */
    private val webp = "RIFF....WEBPVP8 the rest".toByteArray()

    private fun openViewer(): ClipsActivity {
        clip("a", 1, "Vagabond", webp)
        val activity = open()
        waitFor(activity) { activity.tiles().size == 1 }
        activity.tiles().single().performClick()
        shadowOf(activity.mainLooper).idle()
        return activity
    }

    private fun ClipsActivity.downloadButton() = findViewById<Button>(R.id.btn_download)

    @Test
    @Config(sdk = [34])
    fun aDownloadedClippingGoesToTheGallery() {
        val gallery = Robolectric.buildContentProvider(FakeGallery::class.java).create(MediaStore.AUTHORITY).get()
        val activity = openViewer()
        activity.downloadButton().performClick()
        waitFor(activity) { ShadowToast.getTextOfLatestToast() == "Recorte guardado en la galería" }
        waitFor(activity) { activity.downloadButton().isEnabled }
        assertArrayEquals(webp, gallery.file.readBytes())
        assertEquals("Vagabond - Cap. 1, página 3.webp", gallery.values.getAsString("_display_name"))
        assertEquals("Pictures/Mangastuff", gallery.values.getAsString("relative_path"))
        assertEquals(0, gallery.values.getAsInteger("is_pending"))
        assertFalse(ClipExport.tempFile(app).exists())
    }

    @Test
    @Config(sdk = [26])
    fun beforeAndroid10TheSystemAsksWhereToSaveIt() {
        val activity = openViewer()
        activity.downloadButton().performClick()
        var asked: ShadowActivity.IntentForResult? = null
        waitFor(activity) {
            asked = asked ?: shadowOf(activity).nextStartedActivityForResult
            asked != null
        }
        val intent = asked!!.intent
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, intent.action)
        assertEquals("Vagabond - Cap. 1, página 3.webp", intent.getStringExtra(Intent.EXTRA_TITLE))
        assertFalse(activity.downloadButton().isEnabled)

        // Closed without choosing.
        shadowOf(activity).receiveResult(intent, Activity.RESULT_CANCELED, null)
        waitFor(activity) { activity.downloadButton().isEnabled }
        assertFalse(ClipExport.tempFile(app).exists())
    }

    @Test
    fun aFailedDownloadSaysWhyAndCanBeTriedAgain() {
        val activity = openViewer()
        suwayomi.clips.getValue("a").deleted = true
        activity.downloadButton().performClick()
        waitFor(activity) { ShadowToast.getTextOfLatestToast() == "No se pudo descargar el recorte: Ya no existe." }
        waitFor(activity) { activity.downloadButton().isEnabled }
        assertEquals("Descargar", activity.downloadButton().text.toString())
    }

    @Test
    fun aClippingStillOnTheDeviceSaysSo() {
        suwayomi.down = true
        runBlocking {
            app.container.clips.save(
                ClipDraft(1, "Vagabond", 7, "Cap. 1", 0, 10, Area(0f, 0f, 1f, 1f), 100, 200, ByteArray(8)),
            )
        }
        val activity = open()
        waitFor(activity) { activity.tiles().size == 1 }
        assertTrue(activity.tiles().single().pending)
    }

    @Test
    fun whatWasSeenStaysWithoutTheNetwork() {
        clip("a", 1, "Vagabond")
        val first = open()
        waitFor(first) { first.tiles().size == 1 }

        suwayomi.down = true
        val activity = open()
        waitFor(activity) { activity.tiles().size == 1 }
        activity.findViewById<View>(R.id.tab_bookmarks).performClick()
        waitFor(activity) { activity.shows("No se pudieron cargar los marcadores") }
        activity.findViewById<View>(R.id.tab_clips).performClick()
        waitFor(activity) { activity.tiles().size == 1 }
    }

    @Test
    fun bothTabsSayWhenThereIsNothing() {
        val activity = open()
        waitFor(activity) { activity.shows("Aún no hay recortes") }
        activity.findViewById<View>(R.id.tab_bookmarks).performClick()
        waitFor(activity) { activity.shows("Aún no hay marcadores") }
        assertTrue(activity.findViewById<View>(R.id.tab_bookmarks).isSelected)
        assertEquals("Marcadores, 0", activity.findViewById<View>(R.id.tab_bookmarks).contentDescription)
    }

    @Test
    fun anUnmarkedChapterStaysDimmedAndCanBeMarkedAgain() {
        suwayomi.mangas[1] = "Vagabond"
        suwayomi.chapters[4] = FakeSuwayomi.FakeChapter(4, 1, "Cap. 4", isBookmarked = true)
        val activity = open()
        activity.findViewById<View>(R.id.tab_bookmarks).performClick()
        fun marker() = activity.list().findViewById<View>(R.id.marker)
        waitFor(activity) { marker() != null }
        fun alpha() = (marker().parent as View).alpha
        fun count() = activity.findViewById<View>(R.id.tab_bookmarks).contentDescription
        assertEquals("Marcadores, 1", count())

        marker().performClick()
        waitFor(activity) { !suwayomi.chapters.getValue(4).isBookmarked && marker() != null && alpha() == 0.45f }
        assertEquals("Marcadores, 0", count())
        assertEquals("Volver a marcar Cap. 4", marker().contentDescription)

        marker().performClick()
        waitFor(activity) { suwayomi.chapters.getValue(4).isBookmarked && marker() != null && alpha() == 1f }
        assertEquals("Marcadores, 1", count())
    }
}
