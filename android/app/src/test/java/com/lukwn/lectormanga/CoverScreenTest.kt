package com.lukwn.lectormanga

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.clips.Area
import com.lukwn.lectormanga.data.clips.ClipDraft
import com.lukwn.lectormanga.data.clips.ClipsHttp
import com.lukwn.lectormanga.data.covers.CoverRepository
import com.lukwn.lectormanga.data.covers.CoversApi
import com.lukwn.lectormanga.data.covers.OWN_COVER_META
import com.lukwn.lectormanga.data.discover.Recommender
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.ui.clips.ClipRowView
import com.lukwn.lectormanga.ui.clips.ClipTile
import com.lukwn.lectormanga.ui.covers.CoverActivity
import com.lukwn.lectormanga.ui.covers.CoverFrameView
import com.lukwn.lectormanga.ui.covers.VolumeTile
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import com.lukwn.lectormanga.ui.widget.FlowGroup
import com.lukwn.lectormanga.ui.widget.NoticeBar
import java.io.ByteArrayOutputStream
import java.util.concurrent.CountDownLatch
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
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
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [26, 34], application = LectorMangaApp::class, qualifiers = "w360dp-h2000dp")
class CoverScreenTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()
    private val aniList = MockWebServer()
    private val own = "11111111-1111-4111-8111-111111111111"

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
        fakeAniList()
        suwayomi.mangas[1] = "Vagabond"
        // Already matched, so that AniList is only asked for its titles.
        suwayomi.mangaMetas[1] = mapOf(Recommender.ANILIST_ID_META to "30")
        suwayomi.volumes = """[
            {"volume":"1","covers":[{"locale":"ja","imageUrl":"/api/clips/volumes/u/ja1"},{"locale":"es","imageUrl":"/api/clips/volumes/u/es1"}]},
            {"volume":"2","covers":[{"locale":"ja","imageUrl":"/api/clips/volumes/u/ja2"}]}]"""
        suwayomi.volumeImage = picture(800, 1400)
    }

    /** The titles of the volumes are asked to AniList: not to the real one. */
    private fun fakeAniList() {
        aniList.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = MockResponse().setBody("{\"data\":{\"page\":{\"media\":[]}}}")
        }
        aniList.start()
        val container = app.container
        val api = AniListApi(OkHttpClient(), aniList.url("/").toString())
        val covers = CoverRepository(
            container.suwayomiApi,
            CoversApi(ClipsHttp(container.prefs, container.httpClient)),
            container.recommendations,
            api,
            container.covers,
            container.appScope,
        )
        AppContainer::class.java.getDeclaredField("ownCovers").apply { isAccessible = true }.set(container, covers)
    }

    @After
    fun tearDown() {
        app.container.db.closeOnceOpen()
        suwayomi.stop()
        aniList.shutdown()
    }

    private fun picture(width: Int, height: Int): ByteArray {
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.WHITE)
        canvas.drawRect(0f, 0f, width / 2f, height / 2f, Paint().apply { color = Color.BLACK })
        return ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
    }

    private fun open(clipId: String? = null): ActivityController<CoverActivity> = Robolectric
        .buildActivity(CoverActivity::class.java, CoverActivity.createIntent(app, 1, "Vagabond", clipId))
        .setup().visible()

    private fun waitFor(done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 15_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        assertTrue(done())
    }

    private fun View.all(): List<View> =
        listOf(this) + ((this as? ViewGroup)?.let { group -> (0 until group.childCount).flatMap { group.getChildAt(it).all() } }.orEmpty())

    private fun Activity.views() = window.decorView.all()
    private fun Activity.volumes() = views().filterIsInstance<VolumeTile>()
    private fun Activity.clips() = views().filterIsInstance<ClipRowView>().flatMap { it.all() }.filterIsInstance<ClipTile>()
        .filter { it.visibility == View.VISIBLE }
    private fun Activity.use() = findViewById<Button>(R.id.btn_use)
    private fun Activity.original() = findViewById<Button>(R.id.btn_original)
    private fun Activity.text(id: Int) = findViewById<TextView>(id).text.toString()

    private fun meta() = suwayomi.mangaMetas[1]?.get(OWN_COVER_META)

    private fun chooseFirstVolume(activity: CoverActivity) {
        waitFor { activity.volumes().isNotEmpty() }
        activity.volumes().first().performClick()
        waitFor { activity.use().isEnabled }
    }

    @Test
    fun `opens with the volumes, in the language with most of them, and another can be picked`() {
        val activity = open().get()
        waitFor { activity.volumes().size == 2 }
        assertEquals(listOf("Tomo 1", "Tomo 2"), activity.volumes().map { it.contentDescription })
        assertTrue(!activity.use().isEnabled)
        assertEquals(View.GONE, activity.original().visibility)

        val languages = activity.findViewById<FlowGroup>(R.id.languages)
        assertEquals(2, languages.childCount)
        assertEquals("Japonés", (languages.getChildAt(0) as TextView).text.toString())
        languages.getChildAt(1).performClick()
        waitFor { activity.volumes().size == 1 }
    }

    @Test
    fun `saving uploads the framed part and points the manga at it`() {
        val activity = open().get()
        chooseFirstVolume(activity)
        assertTrue(activity.findViewById<CoverFrameView>(R.id.cover_frame).movable)
        val gate = CountDownLatch(1)
        suwayomi.coverGate = gate
        activity.use().performClick()
        activity.use().performClick()
        // Not at once: the picture may have just been loaded, and its change goes first.
        waitFor { activity.use().text.toString() == "Guardando…" }
        gate.countDown()
        waitFor { activity.isFinishing }

        val id = suwayomi.covers.keys.single()
        assertEquals(id, meta())
        assertEquals(1, suwayomi.clipRequests.count { it == "POST /covers" })
        val saved = suwayomi.covers.getValue(id)
        val size = BitmapFactory.decodeByteArray(saved, 0, saved.size)
        assertEquals(800 to 1200, size.width to size.height)

        val result = shadowOf(activity)
        assertEquals(Activity.RESULT_OK, result.resultCode)
        assertEquals("", result.resultIntent.getStringExtra(CoverActivity.EXTRA_PREVIOUS))
    }

    @Test
    fun `without the original, the smaller version is used`() {
        suwayomi.volumeOriginalStatus = 500
        val activity = open().get()
        chooseFirstVolume(activity)
        waitFor { activity.findViewById<View>(R.id.error).visibility == View.VISIBLE }
        assertEquals("No se pudo cargar la imagen.", activity.text(R.id.error))
        activity.use().performClick()
        waitFor { activity.isFinishing }
        assertEquals(suwayomi.covers.keys.single(), meta())
    }

    @Test
    fun `going back to the original writes an empty value`() {
        suwayomi.mangaMetas[1] = mapOf(Recommender.ANILIST_ID_META to "30", OWN_COVER_META to own)
        val activity = open().get()
        waitFor { activity.original().visibility == View.VISIBLE }
        activity.original().performClick()
        waitFor { activity.isFinishing }
        assertEquals("", meta())
        assertEquals(own, shadowOf(activity).resultIntent.getStringExtra(CoverActivity.EXTRA_PREVIOUS))
    }

    @Test
    fun `without room on the server the screen stays`() {
        val activity = open().get()
        chooseFirstVolume(activity)
        suwayomi.coverStatus = 507
        activity.use().performClick()
        waitFor { activity.findViewById<View>(R.id.error).visibility == View.VISIBLE }
        assertEquals("No se pudo guardar la portada: No caben más portadas.", activity.text(R.id.error))
        assertTrue(!activity.isFinishing)
        assertTrue(activity.use().isEnabled)
        assertNull(meta())
    }

    @Test
    fun `it opens on the clippings with the given one chosen`() {
        runBlocking {
            app.container.clips.save(
                ClipDraft(1, "Vagabond", 7, "Cap. 1", 2, 10, Area(0f, 0f, 1f, 1f), 400, 500, picture(400, 500)),
            )
        }
        waitFor { suwayomi.clips.isNotEmpty() }
        val id = suwayomi.clips.keys.single()
        val activity = open(id).get()
        waitFor { activity.clips().size == 1 }
        waitFor { activity.clips().single().isSelected }
    }

    @Test
    fun `a rotation keeps the choice and the tab`() {
        val controller = open()
        chooseFirstVolume(controller.get())
        controller.recreate()
        val activity = controller.get()
        waitFor { activity.volumes().isNotEmpty() && activity.use().isEnabled }
        assertTrue(activity.volumes().first().isSelected)
    }

    @Test
    @Config(qualifiers = "w800dp-h600dp")
    fun `on a wide screen the frame stays beside the list`() {
        val activity = open().get()
        chooseFirstVolume(activity)
        assertNotNull(activity.findViewById<View>(R.id.cover_frame))
        assertTrue(activity.findViewById<RecyclerView>(R.id.list).findViewById<View>(R.id.cover_frame) == null)
    }

    private fun openFicha(): MangaDetailActivity = Robolectric
        .buildActivity(MangaDetailActivity::class.java, MangaDetailActivity.createIntent(app, 1, "Vagabond"))
        .setup().visible().get()

    @Test
    fun `the ficha offers it only for a manga in the library`() {
        suwayomi.notInLibrary += 1
        val outside = openFicha()
        waitFor { outside.findViewById<TextView>(R.id.btn_library)?.text?.toString() == app.getString(R.string.manga_add_library) && "Manga" in suwayomi.operations }
        assertEquals(View.GONE, outside.findViewById<View>(R.id.btn_change_cover).visibility)

        suwayomi.notInLibrary -= 1
        val inside = openFicha()
        waitFor { inside.findViewById<View>(R.id.btn_change_cover)?.visibility == View.VISIBLE }
    }

    @Test
    fun `back from the picker the change can be undone`() {
        suwayomi.mangaMetas[1] = mapOf(Recommender.ANILIST_ID_META to "30", OWN_COVER_META to own)
        val ficha = openFicha()
        waitFor { ficha.findViewById<View>(R.id.btn_change_cover)?.visibility == View.VISIBLE }
        ficha.findViewById<View>(R.id.btn_change_cover).performClick()
        val started = shadowOf(ficha).nextStartedActivityForResult
        assertEquals(CoverActivity::class.java.name, started.intent.component!!.className)

        runBlocking { app.container.ownCovers.write(1, "") }
        shadowOf(ficha).receiveResult(
            started.intent,
            Activity.RESULT_OK,
            android.content.Intent()
                .putExtra(CoverActivity.EXTRA_MANGA_ID, 1)
                .putExtra(CoverActivity.EXTRA_PREVIOUS, own),
        )
        val notice = ficha.findViewById<NoticeBar>(R.id.notice)
        assertEquals(View.VISIBLE, notice.visibility)
        assertEquals("Portada cambiada", (notice.getChildAt(0) as TextView).text.toString())
        notice.getChildAt(1).performClick()
        waitFor { meta() == own }
    }
}
