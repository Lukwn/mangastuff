package com.lukwn.lectormanga

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.os.Build
import android.os.Looper
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import androidx.fragment.app.FragmentActivity
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.viewpager2.widget.ViewPager2
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.prefs.MangaReaderOverride
import com.lukwn.lectormanga.data.prefs.ReaderMode
import com.lukwn.lectormanga.data.prefs.TapZones
import com.lukwn.lectormanga.ui.reader.CascadeReaderView
import com.lukwn.lectormanga.ui.reader.ChapterEnd
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import com.lukwn.lectormanga.ui.reader.ReaderPageSource
import java.io.ByteArrayOutputStream
import java.time.Duration
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [26, 34], application = LectorMangaApp::class)
class ReaderPolishTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()
    private val held = CountDownLatch(1)

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        suwayomi.pageImage = png(600, 900)
        suwayomi.mangas[1] = "Manga"
        suwayomi.chapters[7] = FakeSuwayomi.FakeChapter(7, 1, "Cap. 1")
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
    }

    @After
    fun tearDown() {
        held.countDown()
        app.container.db.closeOnceOpen()
        suwayomi.stop()
    }

    private fun png(width: Int, height: Int): ByteArray {
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        Canvas(bitmap).drawColor(Color.WHITE)
        val output = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)
        return output.toByteArray()
    }

    private fun mode(mode: ReaderMode) {
        val settings = app.container.prefs.readerSettings
        app.container.prefs.readerSettings =
            settings.copy(mangaOverrides = mapOf(1 to MangaReaderOverride(mode = mode)))
    }

    private fun open(chapter: Int = 7): ActivityController<ReaderActivity> {
        val intent = ReaderActivity.createIntent(app, 1, "Manga", chapter)
        val controller = Robolectric.buildActivity(ReaderActivity::class.java, intent).setup().visible()
        waitFor("the reader") { controller.get().reader() != null }
        return controller
    }

    private fun idle(millis: Long = 50) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(millis))

    private fun waitFor(what: String, done: () -> Boolean) {
        repeat(200) {
            idle()
            if (done()) return
            Thread.sleep(25)
        }
        throw AssertionError("Waited too long for $what")
    }

    private fun ViewGroup.all(): List<View> =
        (0 until childCount).map { getChildAt(it) }.flatMap { listOf(it) + ((it as? ViewGroup)?.all().orEmpty()) }

    private fun ReaderActivity.reader(): ViewGroup? =
        findViewById<ViewGroup>(R.id.reader_container).getChildAt(0) as? ViewGroup

    private fun ViewGroup.shown(id: Int): View? = all().firstOrNull { it.id == id && it.visibility == View.VISIBLE }

    private fun ReaderActivity.label() = findViewById<TextView>(R.id.hud_page_label).text.toString()

    private fun ReaderActivity.chapterName() = findViewById<TextView>(R.id.hud_chapter_name).text.toString()

    private fun ReaderActivity.hudShown() = findViewById<View>(R.id.hud_bottom).visibility == View.VISIBLE

    private fun View.tap(x: Float, y: Float) {
        val down = SystemClock.uptimeMillis()
        for (action in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
            val event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, x, y, 0)
            dispatchTouchEvent(event)
            event.recycle()
        }
        // Long enough to know it was not a double tap.
        idle(600)
    }

    private fun pages(chapter: Int) = suwayomi.operations.count { it == "FetchChapterPages" } to
        suwayomi.pageRequests.count { it.startsWith("$chapter/") }

    @Test
    fun aPageThatFailedIsLoadedAgainFromItsButton() {
        for (mode in listOf(ReaderMode.CASCADE, ReaderMode.SINGLE_PAGE)) {
            mode(mode)
            suwayomi.brokenPages += "7/0"
            val controller = open()
            val reader = controller.get().reader()!!
            waitFor("the error of $mode") { reader.shown(R.id.page_error) != null }
            assertEquals(
                "No se pudo cargar la página 1",
                reader.shown(R.id.page_error)!!.findViewById<TextView>(R.id.page_error_text).text.toString(),
            )
            suwayomi.brokenPages.clear()
            val before = suwayomi.pageRequests.count { it == "7/0" }
            reader.shown(R.id.page_error)!!.findViewById<View>(R.id.btn_page_retry).performClick()
            waitFor("the download in $mode") { suwayomi.pageRequests.count { it == "7/0" } > before }
            // The image view does not finish decoding on the simulated Android 8.
            if (Build.VERSION.SDK_INT > 26) {
                waitFor("the page in $mode") { reader.shown(R.id.page_error) == null && reader.shown(R.id.ssiv) != null }
            }
            controller.pause().stop().destroy()
        }
    }

    // The image view does not finish decoding on the simulated Android 8.
    @Config(sdk = [34])
    @Test
    fun aPageNothingCanDecodeIsDownloadedAgain() {
        mode(ReaderMode.SINGLE_PAGE)
        suwayomi.pageImages["7/0"] = ByteArray(64) { 7 }
        val activity = open().get()
        val reader = activity.reader()!!
        waitFor("the error") { reader.shown(R.id.page_error) != null }
        suwayomi.pageImages.clear()
        val before = suwayomi.pageRequests.count { it == "7/0" }
        reader.shown(R.id.page_error)!!.findViewById<View>(R.id.btn_page_retry).performClick()
        waitFor("the download") { suwayomi.pageRequests.count { it == "7/0" } > before }
        waitFor("the page") { reader.shown(R.id.page_error) == null && reader.shown(R.id.ssiv) != null }
    }

    @Test
    fun tapsWorkWhileThePageLoadsAndAfterItFailed() {
        mode(ReaderMode.SINGLE_PAGE)
        suwayomi.onPageRequest = { held.await(20, TimeUnit.SECONDS) }
        val activity = open().get()
        val reader = activity.reader()!!
        idle()
        assertTrue(reader.shown(R.id.spinner) != null)

        reader.tap(reader.width / 2f, reader.height / 2f)
        assertTrue(activity.hudShown())
        reader.tap(reader.width / 2f, reader.height / 2f)
        assertTrue(!activity.hudShown())

        // Right to left: the left side goes forward.
        reader.tap(reader.width * 0.1f, reader.height / 2f)
        waitFor("the next page") { activity.label() == "2 / 4" }
    }

    @Test
    fun theReaderComesBackToTheChapterAndPageBeingRead() {
        suwayomi.chapters[8] = FakeSuwayomi.FakeChapter(8, 1, "Cap. 2", isRead = true)
        mode(ReaderMode.SINGLE_PAGE)
        val controller = open()
        controller.get().findViewById<View>(R.id.btn_next_chapter).performClick()
        waitFor("the second chapter") {
            controller.get().chapterName().startsWith("Cap. 2") && controller.get().reader() != null
        }
        val reader = controller.get().reader()!!
        reader.tap(reader.width * 0.1f, reader.height / 2f)
        waitFor("the second page") { controller.get().label() == "2 / 4" }

        controller.recreate()
        waitFor("the same place") {
            controller.get().chapterName().startsWith("Cap. 2") && controller.get().reader() != null &&
                controller.get().label() == "2 / 4"
        }
    }

    private fun copies() {
        fun add(id: Int, name: String, number: Double, group: String) {
            suwayomi.chapters[id] = FakeSuwayomi.FakeChapter(id, 1, name, number = number, scanlator = group)
        }
        add(7, "1 A", 1.0, "A")
        add(8, "1 B", 1.0, "B")
        add(9, "2 A", 2.0, "A")
        add(10, "2 B", 2.0, "B")
        add(11, "3 A", 3.0, "A")
    }

    private fun ReaderActivity.readToTheEnd() {
        val reader = reader()!!
        // Right to left: the left side goes forward. One more for the end panel.
        for (page in 2..4) {
            reader.tap(reader.width * 0.1f, reader.height / 2f)
            waitFor("page $page") { label() == "$page / 4" }
        }
        reader.tap(reader.width * 0.1f, reader.height / 2f)
        waitFor("the end panel") { reader.shown(R.id.btn_next_chapter) != null }
    }

    private fun ViewGroup.text(id: Int) = (shown(id) as TextView?)?.text?.toString()

    @Test
    fun aFinishedChapterTakesItsCopiesWithIt() {
        copies()
        mode(ReaderMode.SINGLE_PAGE)
        val activity = open().get()
        activity.readToTheEnd()

        waitFor("the copy") { suwayomi.chapters.getValue(8).isRead }
        val (ids, patch) = suwayomi.chapterPatches.single()
        assertEquals(listOf(8), ids)
        assertEquals(setOf("isRead"), patch.keys)
        assertEquals(0L, suwayomi.chapters.getValue(8).lastReadAtSeconds)
        // 2 and 3, once each.
        assertEquals(app.getString(R.string.reader_left, 2), activity.reader()!!.text(R.id.next_left))

        activity.reader()!!.shown(R.id.btn_next_chapter)!!.performClick()
        waitFor("the next number") { activity.chapterName().startsWith("2 A") && activity.reader() != null }
        activity.readToTheEnd()
        // Only the third is left: the one just read before does not count any more.
        assertEquals(null, activity.reader()!!.text(R.id.next_left))

        activity.findViewById<View>(R.id.btn_prev_chapter).performClick()
        waitFor("the one before") { activity.chapterName().startsWith("1 A") }
    }

    @Test
    fun theSeriesEndsAtTheLastNumberWhicheverGroupIsRead() {
        copies()
        suwayomi.chapters.remove(11)
        suwayomi.chapters.getValue(7).isRead = true
        suwayomi.statuses[1] = "COMPLETED"
        mode(ReaderMode.SINGLE_PAGE)
        val activity = open(9).get()
        activity.readToTheEnd()
        waitFor("the ending") {
            activity.reader()!!.text(R.id.btn_next_chapter) == app.getString(R.string.reader_see_ending)
        }
    }

    @Test
    fun aCopyMarkedWithoutConnectionSendsNoPageLater() {
        copies()
        val progress = app.container.progress
        suwayomi.down = true
        val copy = Chapter(id = 8, mangaId = 1, name = "1 B")
        runBlocking { progress.setRead(1, listOf(copy), isRead = true, keepPage = true) }
        suwayomi.down = false
        runBlocking { progress.syncPending() }
        assertTrue(suwayomi.chapters.getValue(8).isRead)
        assertEquals(0L, suwayomi.chapters.getValue(8).lastReadAtSeconds)
    }

    @Test
    fun theNextChapterIsAskedForOnce() {
        suwayomi.chapters[8] = FakeSuwayomi.FakeChapter(8, 1, "Cap. 2")
        val activity = open().get()
        waitFor("the next one") { pages(8) == 2 to 2 }
        idle()

        activity.findViewById<View>(R.id.btn_next_chapter).performClick()
        assertEquals(View.GONE, activity.findViewById<View>(R.id.loading_overlay).visibility)
        waitFor("the second chapter") { activity.chapterName().startsWith("Cap. 2") && activity.reader() != null }
        waitFor("the pages") { activity.reader()!!.shown(R.id.spinner) == null }
        assertEquals(2, suwayomi.operations.count { it == "FetchChapterPages" })
    }

    @Test
    fun aWidePageRegroupsTheSpreadsWithoutLeavingThePageInView() {
        mode(ReaderMode.DOUBLE_PAGE)
        suwayomi.pageImages["7/2"] = png(900, 600)
        val wide = CountDownLatch(1)
        suwayomi.heldPages["7/2"] = wide
        val activity = open().get()
        val reader = activity.reader()!!
        val pager = reader.getChildAt(0) as ViewPager2
        waitFor("the spreads") { pager.adapter?.itemCount == 4 }
        reader.tap(reader.width * 0.1f, reader.height / 2f)
        waitFor("the pair") { activity.label() == "2-3 / 4" }

        wide.countDown()
        // Cover, 2, 3, 4 and the end panel.
        waitFor("the regrouping") { pager.adapter?.itemCount == 5 }
        idle(500)
        assertEquals(1, pager.currentItem)
        assertEquals("2 / 4", activity.label())
    }

    @Test
    fun turningTheDeviceKeepsThePageInCascade() {
        val controller = Robolectric.buildActivity(FragmentActivity::class.java).setup().visible()
        val activity = controller.get()
        val source = ReaderPageSource(
            context = activity,
            chapterId = 7,
            localCbzUri = null,
            remoteUrls = List(8) { "/page/7/$it" },
            safStorage = app.container.safStorage,
            okHttpClient = app.container.httpClient.authClient,
            suwayomiApi = app.container.suwayomiApi,
        )
        source.open()
        val scope: CoroutineScope = MainScope()
        val view = CascadeReaderView(activity)
        var page = -1
        view.onPageChanged = { page = it }
        val frame = FrameLayout(activity)
        frame.addView(view, FrameLayout.LayoutParams(300, 500))
        activity.setContentView(frame)
        view.bind(source, scope, 0, 3, TapZones.NORMAL, false, 0, Color.BLACK, ChapterEnd(null, null, 0))
        idle()
        view.goToPage(3)
        val list = view.getChildAt(0) as RecyclerView
        waitFor("the page") { list.findViewHolderForAdapterPosition(3)?.itemView?.height == 450 }
        list.scrollBy(0, 100)
        idle()
        assertEquals(3, page)
        val reported = mutableListOf<Int>()
        view.onPageChanged = { reported += it }

        for (size in listOf(600 to 300, 300 to 500)) {
            view.layoutParams = FrameLayout.LayoutParams(size.first, size.second)
            idle()
            val item = (list.layoutManager as LinearLayoutManager).findViewByPosition(3)!!
            assertEquals(size.first * 3 / 2, item.height)
            // The same part of the page on the line it is read at.
            val fraction = (size.second * 0.45f - item.top) / item.height
            assertEquals((500 * 0.45f + 100) / 450, fraction, 0.02f)
        }
        assertEquals(emptyList<Int>(), reported)
        scope.cancel()
        source.close()
    }
}
