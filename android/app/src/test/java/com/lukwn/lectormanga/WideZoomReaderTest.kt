package com.lukwn.lectormanga

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.viewpager2.widget.ViewPager2
import androidx.work.testing.WorkManagerTestInitHelper
import com.davemorrissey.labs.subscaleview.SubsamplingScaleImageView
import com.lukwn.lectormanga.data.prefs.MangaReaderOverride
import com.lukwn.lectormanga.data.prefs.ReaderMode
import com.lukwn.lectormanga.data.prefs.ReadingDirection
import com.lukwn.lectormanga.ui.reader.PagedReaderView
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import java.io.ByteArrayOutputStream
import java.time.Duration
import kotlin.math.abs
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Wide pages read by halves. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
// The image view does not finish decoding on the simulated Android 8.
@Config(sdk = [34], application = LectorMangaApp::class)
class WideZoomReaderTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        suwayomi.pageImage = widePage()
        suwayomi.mangas[1] = "Manga"
        suwayomi.chapters[7] = FakeSuwayomi.FakeChapter(7, 1, "Cap. 1")
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
    }

    @After
    fun tearDown() {
        app.container.db.closeOnceOpen()
        suwayomi.stop()
    }

    private fun widePage(): ByteArray {
        val bitmap = Bitmap.createBitmap(1400, 1000, Bitmap.Config.ARGB_8888)
        Canvas(bitmap).drawColor(Color.GRAY)
        val output = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)
        return output.toByteArray()
    }

    private fun idle(millis: Long = 50) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(millis))

    private fun ViewGroup.all(): List<View> =
        (0 until childCount).map { getChildAt(it) }.flatMap { listOf(it) + ((it as? ViewGroup)?.all().orEmpty()) }

    private fun ReaderActivity.reader(): ViewGroup? =
        findViewById<ViewGroup>(R.id.reader_container).getChildAt(0) as? ViewGroup

    private fun ReaderActivity.label() = findViewById<TextView>(R.id.hud_page_label).text.toString()

    private fun open(zoomWide: Boolean, direction: ReadingDirection = ReadingDirection.RTL): ReaderActivity {
        val override = MangaReaderOverride(
            mode = ReaderMode.SINGLE_PAGE,
            direction = direction,
            trimMargins = false,
            zoomWide = zoomWide,
        )
        app.container.prefs.readerSettings =
            app.container.prefs.readerSettings.copy(mangaOverrides = mapOf(1 to override))
        val intent = ReaderActivity.createIntent(app, 1, "Manga", 7)
        val activity = Robolectric.buildActivity(ReaderActivity::class.java, intent).setup().visible().get()
        waitFor(activity, "the reader") { activity.reader() != null }
        return activity
    }

    /** The image view only gets ready, and only moves, by being drawn. */
    private fun waitFor(activity: ReaderActivity, what: String, done: () -> Boolean) {
        repeat(200) {
            idle()
            activity.reader()?.let { reader ->
                if (reader.width > 0) {
                    reader.draw(Canvas(Bitmap.createBitmap(reader.width, reader.height, Bitmap.Config.ARGB_8888)))
                }
            }
            if (done()) return
            Thread.sleep(25)
        }
        val page = activity.page()
        throw AssertionError("Waited too long for $what; at ${page?.scale} ${page?.center} ${activity.label()}")
    }

    /** The image of the current page. */
    private fun ReaderActivity.page(): SubsamplingScaleImageView? {
        val pager = (reader() as? PagedReaderView)?.getChildAt(0) as? ViewPager2 ?: return null
        val list = pager.getChildAt(0) as RecyclerView
        val holder = list.findViewHolderForAdapterPosition(pager.currentItem) ?: return null
        return (holder.itemView as ViewGroup).all().filterIsInstance<SubsamplingScaleImageView>()
            .firstOrNull { it.isReady }
    }

    /** -1 the left half, 1 the right one, 0 the whole page, null in between. */
    private fun ReaderActivity.shows(): Int? {
        val page = page() ?: return null
        val center = page.center ?: return null
        val half = page.width / page.scale / 2
        return when {
            page.scale < page.width / 1400f * 1.01f -> 0
            abs(page.scale - 2f * page.width / 1400f) > 0.02f &&
                abs(page.scale - page.height / 1000f) > 0.02f -> null
            abs(center.x - half) < 2f -> -1
            abs(center.x - (page.sWidth - half)) < 2f -> 1
            else -> null
        }
    }

    private fun ReaderActivity.waitToShow(side: Int, label: String) =
        waitFor(this, "side $side of $label") { this.label() == label && shows() == side }

    /** Lets an animation and the pager come to rest. */
    private fun settle(activity: ReaderActivity) {
        var frames = 0
        waitFor(activity, "rest") { ++frames == 20 }
    }

    private fun ReaderActivity.step(delta: Int) = (reader() as PagedReaderView).step(delta)

    @Test
    fun `a wide page is read right half first, then left, then turned`() {
        val activity = open(zoomWide = true)
        activity.waitToShow(0, "1 / 4")
        activity.waitToShow(1, "1 / 4")
        settle(activity)
        activity.step(1)
        activity.waitToShow(-1, "1 / 4")
        settle(activity)
        activity.step(1)
        activity.waitToShow(1, "2 / 4")
        settle(activity)
        activity.step(-1)
        // Back on its last half.
        activity.waitToShow(-1, "1 / 4")
        settle(activity)
        activity.step(-1)
        activity.waitToShow(1, "1 / 4")
    }

    @Test
    fun `a page not seen yet, reached from a later one, starts at its last half`() {
        val activity = open(zoomWide = true)
        activity.waitToShow(1, "1 / 4")
        (activity.reader() as PagedReaderView).goToPage(3)
        activity.waitToShow(1, "4 / 4")
        settle(activity)
        activity.step(-1)
        activity.waitToShow(-1, "3 / 4")
    }

    @Test
    fun `left to right starts on the left half`() {
        val activity = open(zoomWide = true, direction = ReadingDirection.LTR)
        activity.waitToShow(-1, "1 / 4")
        settle(activity)
        activity.step(1)
        activity.waitToShow(1, "1 / 4")
    }

    @Test
    fun `without the setting the page stays whole and turns at once`() {
        val activity = open(zoomWide = false)
        activity.waitToShow(0, "1 / 4")
        settle(activity)
        assertEquals(0, activity.shows())
        activity.step(1)
        assertEquals("2 / 4", activity.label())
    }
}
