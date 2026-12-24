package com.lukwn.lectormanga

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.os.Looper
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.viewpager2.widget.ViewPager2
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.prefs.MangaReaderOverride
import com.lukwn.lectormanga.data.prefs.ReaderMode
import com.lukwn.lectormanga.ui.reader.CascadeReaderView
import com.lukwn.lectormanga.ui.reader.PagedReaderView
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import java.io.ByteArrayOutputStream
import java.time.Duration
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
import org.robolectric.annotation.GraphicsMode

/** Going on to the next chapter with the gesture that turns pages. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], application = LectorMangaApp::class)
class ChapterTurnTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        suwayomi.pageImage = png(600, 900)
        suwayomi.mangas[1] = "Manga"
        suwayomi.chapters[7] = FakeSuwayomi.FakeChapter(7, 1, "Cap. 1")
        suwayomi.chapters[8] = FakeSuwayomi.FakeChapter(8, 1, "Cap. 2")
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
    }

    @After
    fun tearDown() {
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

    private fun ViewGroup.shown(id: Int): View? = all().firstOrNull { it.id == id && it.visibility == View.VISIBLE }

    private fun ReaderActivity.reader(): ViewGroup? =
        findViewById<ViewGroup>(R.id.reader_container).getChildAt(0) as? ViewGroup

    private fun ReaderActivity.label() = findViewById<TextView>(R.id.hud_page_label).text.toString()

    private fun ReaderActivity.chapterName() = findViewById<TextView>(R.id.hud_chapter_name).text.toString()

    private fun open(mode: ReaderMode, chapter: Int = 7): ReaderActivity {
        val settings = app.container.prefs.readerSettings
        app.container.prefs.readerSettings =
            settings.copy(mangaOverrides = mapOf(1 to MangaReaderOverride(mode = mode)))
        val intent = ReaderActivity.createIntent(app, 1, "Manga", chapter)
        val activity = Robolectric.buildActivity(ReaderActivity::class.java, intent).setup().visible().get()
        waitFor("the reader") { activity.reader() != null }
        repeat(5) { idle() }
        return activity
    }

    private fun View.send(action: Int, down: Long, x: Float, y: Float) {
        val event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, x, y, 0)
        dispatchTouchEvent(event)
        event.recycle()
    }

    private fun View.drag(fromX: Float, fromY: Float, toX: Float, toY: Float) {
        val down = SystemClock.uptimeMillis()
        send(MotionEvent.ACTION_DOWN, down, fromX, fromY)
        for (step in 1..8) {
            idle(16)
            send(MotionEvent.ACTION_MOVE, down, fromX + (toX - fromX) * step / 8, fromY + (toY - fromY) * step / 8)
        }
        send(MotionEvent.ACTION_UP, down, toX, toY)
        idle(1000)
    }

    private fun View.tap(x: Float, y: Float) {
        val down = SystemClock.uptimeMillis()
        send(MotionEvent.ACTION_DOWN, down, x, y)
        send(MotionEvent.ACTION_UP, down, x, y)
        // Long enough to know it was not a double tap.
        idle(600)
    }

    private fun PagedReaderView.pager() = getChildAt(0) as ViewPager2

    private fun ReaderActivity.onTheEndPanel(): PagedReaderView {
        val view = reader() as PagedReaderView
        view.goToPage(3)
        idle()
        view.step(1)
        waitFor("the end panel") { view.pager().currentItem == 4 && view.shown(R.id.btn_next_chapter) != null }
        idle(500)
        return view
    }

    /** Counts the times the next chapter is asked for, which it still opens. */
    private fun PagedReaderView.countTurns(): () -> Int {
        var turns = 0
        val open = onNextChapter
        onNextChapter = {
            turns++
            open?.invoke()
        }
        return { turns }
    }

    @Test
    fun `swiping past the end panel opens the next chapter once, from either block`() {
        // Right to left: the finger goes to the right. The white block is above, the next one below.
        for (height in listOf(0.05f, 0.9f)) {
            val activity = open(ReaderMode.SINGLE_PAGE)
            val view = activity.onTheEndPanel()
            val turns = view.countTurns()
            view.drag(view.width * 0.1f, view.height * height, view.width * 0.9f, view.height * height)
            waitFor("the next chapter at $height") { activity.chapterName().startsWith("Cap. 2") }
            idle(500)
            assertEquals(1, turns())
            activity.finish()
        }
    }

    @Test
    fun `there is nothing past the end of the last chapter, finished or not`() {
        for (status in listOf("ONGOING", "COMPLETED")) {
            suwayomi.statuses[1] = status
            suwayomi.chapters.getValue(7).isRead = true
            val activity = open(ReaderMode.SINGLE_PAGE, chapter = 8)
            val view = activity.reader() as PagedReaderView
            repeat(10) {
                idle()
                Thread.sleep(10)
            }
            // Four pages and the panel.
            assertEquals(5, view.pager().adapter!!.itemCount)
            activity.finish()
        }
    }

    @Test
    fun `a tap on the white block follows the tap zones`() {
        val activity = open(ReaderMode.SINGLE_PAGE)
        var view = activity.onTheEndPanel()
        // Right to left: the right side goes back.
        view.tap(view.width * 0.9f, 10f)
        waitFor("the last page") { activity.label() == "4 / 4" && view.pager().currentItem == 3 }

        view = activity.onTheEndPanel()
        view.tap(view.width * 0.1f, 10f)
        waitFor("the next chapter") { activity.chapterName().startsWith("Cap. 2") }
    }

    private fun ReaderActivity.cascade(): Pair<CascadeReaderView, RecyclerView> {
        val view = reader() as CascadeReaderView
        val list = view.getChildAt(0) as RecyclerView
        waitFor("the pages") { view.shown(R.id.spinner) == null }
        return view to list
    }

    private fun RecyclerView.toTheEnd() {
        scrollToPosition(adapter!!.itemCount - 1)
        idle()
        scrollBy(0, 100_000)
        idle()
    }

    @Test
    fun `a step at the end of the cascade opens the next chapter, unless the key is held`() {
        val activity = open(ReaderMode.CASCADE)
        val (view, list) = activity.cascade()
        list.toTheEnd()
        view.step(1, held = true)
        repeat(5) { idle() }
        assertTrue(activity.chapterName().startsWith("Cap. 1"))
        view.step(1)
        waitFor("the next chapter") { activity.chapterName().startsWith("Cap. 2") }
    }

    @Test
    fun `only a new pull up from the end of the cascade opens the next chapter`() {
        val activity = open(ReaderMode.CASCADE)
        val (view, list) = activity.cascade()
        val x = view.width / 2f
        list.toTheEnd()
        list.scrollBy(0, -100)
        idle()

        // Gets to the end and no further.
        view.drag(x, view.height * 0.9f, x, view.height * 0.2f)
        repeat(5) { idle() }
        assertEquals(false, list.canScrollVertically(1))
        assertTrue(activity.chapterName().startsWith("Cap. 1"))

        view.drag(x, view.height * 0.9f, x, view.height * 0.6f)
        waitFor("the next chapter") { activity.chapterName().startsWith("Cap. 2") }
    }
}
