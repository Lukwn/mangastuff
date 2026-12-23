package com.lukwn.lectormanga

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import androidx.viewpager2.widget.ViewPager2
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.clips.Area
import com.lukwn.lectormanga.data.clips.ClipDraft
import com.lukwn.lectormanga.ui.clips.ClipRowView
import com.lukwn.lectormanga.ui.clips.ClipTile
import com.lukwn.lectormanga.ui.clips.ClipsActivity
import com.lukwn.lectormanga.ui.widget.NoticeBar
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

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

    @After
    fun tearDown() {
        app.container.db.closeOnceOpen()
        suwayomi.stop()
    }

    /** Narrow ones, so that three share a row and all are on screen. */
    private fun clip(id: String, mangaId: Int, title: String) {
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
        suwayomi.clips[id] = FakeSuwayomi.FakeClip(id, fields, "")
    }

    private fun open(): ClipsActivity =
        Robolectric.buildActivity(ClipsActivity::class.java, ClipsActivity.createIntent(app)).setup().visible().get()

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
