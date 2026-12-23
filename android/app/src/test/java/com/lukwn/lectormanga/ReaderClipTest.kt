package com.lukwn.lectormanga

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Looper
import android.os.SystemClock
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.fragment.app.FragmentActivity
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import com.davemorrissey.labs.subscaleview.SubsamplingScaleImageView
import com.lukwn.lectormanga.data.prefs.MangaReaderOverride
import com.lukwn.lectormanga.data.prefs.ReaderMode
import com.lukwn.lectormanga.ui.reader.CascadeReaderView
import com.lukwn.lectormanga.ui.reader.PagedReaderView
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import com.lukwn.lectormanga.ui.reader.clipping.ClipOverlay
import com.lukwn.lectormanga.ui.reader.clipping.shown
import java.io.ByteArrayOutputStream
import java.time.Duration
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [26, 34], application = LectorMangaApp::class)
class ReaderClipTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        suwayomi.pageImage = page()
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

    /** Two black panels on white paper. */
    private fun page(): ByteArray {
        val bitmap = Bitmap.createBitmap(600, 900, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.WHITE)
        val ink = Paint().apply { color = Color.BLACK }
        canvas.drawRect(30f, 30f, 570f, 420f, ink)
        canvas.drawRect(30f, 480f, 570f, 870f, ink)
        val output = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)
        return output.toByteArray()
    }

    private fun open(): ReaderActivity {
        val intent = ReaderActivity.createIntent(app, 1, "Manga", 7)
        val activity = Robolectric.buildActivity(ReaderActivity::class.java, intent).setup().visible().get()
        waitFor("the page") { activity.reader()?.let { it.spinnersGone() } == true }
        return activity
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

    private fun ViewGroup.spinnersGone(): Boolean {
        val spinners = all().filter { it.id == R.id.spinner }
        return spinners.isNotEmpty() && spinners.first().visibility == View.GONE
    }

    private fun ReaderActivity.overlay(): ClipOverlay? =
        findViewById<ViewGroup>(R.id.reader_root).all().filterIsInstance<ClipOverlay>().firstOrNull()

    private fun ReaderActivity.hudShown() = findViewById<View>(R.id.hud_bottom).visibility == View.VISIBLE

    private fun View.touch(action: Int, down: Long, x: Float, y: Float) {
        val event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, x, y, 0)
        dispatchTouchEvent(event)
        event.recycle()
    }

    private fun View.hold(x: Float, y: Float) {
        val down = SystemClock.uptimeMillis()
        touch(MotionEvent.ACTION_DOWN, down, x, y)
        idle(800)
        touch(MotionEvent.ACTION_UP, down, x, y)
        idle()
    }

    @Test
    fun aLongPressIsTakenOnceAndADoubleTapIsNone() {
        val activity = Robolectric.buildActivity(FragmentActivity::class.java).setup().visible().get()
        for (view in listOf(CascadeReaderView(activity), PagedReaderView(activity))) {
            var presses = 0
            var toggles = 0
            when (view) {
                is CascadeReaderView -> {
                    view.onLongPress = { _, _ -> presses++ >= 0 }
                    view.onToggleHud = { toggles++ }
                }
                is PagedReaderView -> {
                    view.onLongPress = { _, _ -> presses++ >= 0 }
                    view.onToggleHud = { toggles++ }
                }
            }
            activity.setContentView(view)
            idle()

            view.hold(100f, 100f)
            assertEquals(1, presses)
            assertEquals(0, toggles)

            idle(1000)
            var down = SystemClock.uptimeMillis()
            view.touch(MotionEvent.ACTION_DOWN, down, 100f, 100f)
            view.touch(MotionEvent.ACTION_UP, down, 100f, 100f)
            idle(100)
            down = SystemClock.uptimeMillis()
            view.touch(MotionEvent.ACTION_DOWN, down, 100f, 100f)
            idle(800)
            view.touch(MotionEvent.ACTION_UP, down, 100f, 100f)
            assertEquals(1, presses)
        }
    }

    @Test
    fun holdingAPanelOpensTheClippingAndSavingItUploadsIt() {
        val activity = open()
        val reader = activity.reader()!!
        reader.hold(reader.width / 2f, reader.width / 3f)

        val overlay = activity.overlay()
        assertNotNull(overlay)
        assertTrue(!activity.hudShown())
        activity.onKeyDown(KeyEvent.KEYCODE_VOLUME_DOWN, null)
        val title = overlay!!.findViewById<TextView>(R.id.clip_title)
        waitFor("the panel") { title.text == activity.getString(R.string.clip_title_panel) }

        overlay.findViewById<View>(R.id.btn_clip_save).performClick()
        assertNull(activity.overlay())
        assertTrue(activity.hudShown())
        waitFor("the upload") { suwayomi.clips.isNotEmpty() }
        waitFor("the count") { activity.findViewById<TextView>(R.id.cut_count).text == "1" }

        val clip = suwayomi.clips.values.single().fields
        assertEquals(7, clip.getValue("chapterId").jsonPrimitive.int)
        assertEquals(0, clip.getValue("page").jsonPrimitive.int)
        assertEquals(4, clip.getValue("pageCount").jsonPrimitive.int)
        assertEquals("Cap. 1", clip.getValue("chapterName").jsonPrimitive.content)
        val area = clip.getValue("area").jsonObject
        // The upper panel.
        assertEquals(0.05f, area.getValue("x").jsonPrimitive.content.toFloat(), 0.02f)
        assertEquals(0.43f, area.getValue("height").jsonPrimitive.content.toFloat(), 0.02f)
        assertEquals(540.0, clip.getValue("width").jsonPrimitive.int.toDouble(), 12.0)
    }

    @Test
    fun theButtonOpensWithNothingChosenAndBackCloses() {
        val activity = open()
        activity.findViewById<View>(R.id.btn_cut).performClick()
        val overlay = activity.overlay()!!
        waitFor("the copy") { overlay.alpha == 1f }
        assertEquals(View.GONE, overlay.findViewById<View>(R.id.btn_clip_save).visibility)
        overlay.findViewById<View>(R.id.btn_clip_whole).performClick()
        assertEquals(
            activity.getString(R.string.clip_title_whole),
            overlay.findViewById<TextView>(R.id.clip_title).text.toString(),
        )
        activity.onBackPressedDispatcher.onBackPressed()
        assertNull(activity.overlay())
        assertTrue(!activity.isFinishing)
    }

    // The image view does not finish decoding on the simulated Android 8.
    @Config(sdk = [34])
    @Test
    fun aTrimmedPageIsClippedInFractionsOfTheWholePage() {
        val settings = app.container.prefs.readerSettings
        app.container.prefs.readerSettings = settings.copy(
            mangaOverrides = mapOf(1 to MangaReaderOverride(mode = ReaderMode.SINGLE_PAGE)),
        )
        val activity = open()
        val reader = activity.reader() as PagedReaderView
        val canvas = Canvas(Bitmap.createBitmap(reader.width, reader.height, Bitmap.Config.ARGB_8888))
        fun picture() = reader.all().filterIsInstance<SubsamplingScaleImageView>().firstOrNull { it.isReady }
        waitFor("the picture") {
            reader.draw(canvas)
            picture() != null
        }
        // 5 % of paper at the sides and 3.3 % above and below, less the hair.
        val trimmed = picture()!!
        assertEquals(600 - 2 * 26, trimmed.sWidth)
        assertEquals(900 - 2 * 25, trimmed.sHeight)
        val page = reader.pagesOnScreen().single()
        assertEquals(600f, page.natural.width)
        assertEquals(26f / 600, page.trim.x, 0.001f)
        assertEquals(page.rect.width * page.trim.width, page.shown.width, 0.5f)

        activity.findViewById<View>(R.id.btn_cut).performClick()
        val overlay = activity.overlay()!!
        waitFor("the copy") { overlay.alpha == 1f }
        overlay.findViewById<View>(R.id.btn_clip_whole).performClick()
        overlay.findViewById<View>(R.id.btn_clip_save).performClick()
        waitFor("the upload") { suwayomi.clips.isNotEmpty() }
        val area = suwayomi.clips.values.single().fields.getValue("area").jsonObject
        assertEquals(26f / 600, area.getValue("x").jsonPrimitive.content.toFloat(), 0.001f)
        assertEquals(850f / 900, area.getValue("height").jsonPrimitive.content.toFloat(), 0.001f)

        // Turning it off shows the whole page, without moving.
        app.container.prefs.readerSettings = app.container.prefs.readerSettings.copy(
            mangaOverrides = mapOf(1 to MangaReaderOverride(mode = ReaderMode.SINGLE_PAGE, trimMargins = false)),
        )
        activity.javaClass.getDeclaredMethod("onSettingsChanged").apply { isAccessible = true }.invoke(activity)
        waitFor("the whole page") {
            reader.draw(canvas)
            picture()?.sWidth == 600
        }
    }

    // The image view does not finish decoding on the simulated Android 8.
    @Config(sdk = [34])
    @Test
    fun aPageShownOnItsOwnCanBeHeldToo() {
        val settings = app.container.prefs.readerSettings
        app.container.prefs.readerSettings = settings.copy(
            mangaOverrides = mapOf(1 to MangaReaderOverride(mode = ReaderMode.SINGLE_PAGE)),
        )
        val activity = open()
        val reader = activity.reader()!!
        val canvas = Canvas(Bitmap.createBitmap(reader.width, reader.height, Bitmap.Config.ARGB_8888))
        // The image view only gets ready by being drawn.
        waitFor("the picture") {
            reader.draw(canvas)
            reader.all().filterIsInstance<SubsamplingScaleImageView>().any { it.isReady }
        }
        reader.hold(reader.width / 2f, reader.height / 2f - 50f)
        assertNotNull(activity.overlay())
        assertTrue(!activity.hudShown())
        waitFor("the copy") { activity.overlay()!!.alpha == 1f }
    }
}
