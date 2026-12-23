package com.lukwn.lectormanga

import android.app.Activity
import android.content.Intent
import android.os.Looper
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
import com.lukwn.lectormanga.data.clips.ClipsHttp
import com.lukwn.lectormanga.data.covers.CoverRepository
import com.lukwn.lectormanga.data.covers.CoversApi
import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.discover.Recommender
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.data.prefs.MangaReaderOverride
import com.lukwn.lectormanga.data.prefs.ReaderMode
import com.lukwn.lectormanga.ui.clips.ClipRowView
import com.lukwn.lectormanga.ui.clips.ClipTile
import com.lukwn.lectormanga.ui.covers.CoverActivity
import com.lukwn.lectormanga.ui.ending.EndingActivity
import com.lukwn.lectormanga.ui.ending.FriezeStrip
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import com.lukwn.lectormanga.ui.reader.PagedReaderView
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import java.io.File
import java.time.Duration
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
@Config(sdk = [26, 34], application = LectorMangaApp::class, qualifiers = "w360dp-h640dp")
class EndingScreenTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()
    private val aniList = MockWebServer()
    /** Titles recommended after the manga. */
    @Volatile
    private var recommended = emptyList<String>()
    /** Titles of the sequels of the manga. */
    @Volatile
    private var sequels = emptyList<String>()

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
        fakeAniList()
        suwayomi.mangas[1] = "Vagabond"
        suwayomi.statuses[1] = "COMPLETED"
        suwayomi.authors[1] = "Inoue"
        suwayomi.mangaMetas[1] = mapOf(Recommender.ANILIST_ID_META to "30")
        // Read on two days.
        chapter(7, 1.0, read = true, at = 1_700_000_000)
        chapter(8, 2.0, read = true, at = 1_700_000_000 + 2 * 86_400)
    }

    private fun chapter(id: Int, number: Double, read: Boolean, at: Long = 0) {
        suwayomi.chapters[id] = FakeSuwayomi.FakeChapter(
            id, 1, "Cap. $id", isRead = read, lastReadAtSeconds = at, number = number,
        )
    }

    private fun fakeAniList() {
        aniList.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val body = request.body.readUtf8()
                if ("mediaRecommendation" !in body) return MockResponse().setBody("{\"data\":{\"page\":{\"media\":[]}}}")
                val nodes = recommended.mapIndexed { i, title ->
                    """{"mediaRecommendation":{"id":${100 + i},"type":"MANGA","title":{"english":"$title"}}}"""
                }.joinToString(",")
                val edges = sequels.mapIndexed { i, title ->
                    """{"relationType":"SEQUEL","node":{"id":${200 + i},"type":"MANGA","title":{"english":"$title"}}}"""
                }.joinToString(",")
                return MockResponse().setBody(
                    """{"data":{"media":{"recommendations":{"nodes":[$nodes]},"relations":{"edges":[$edges]}}}}""",
                )
            }
        }
        aniList.start()
        val container = app.container
        val api = AniListApi(OkHttpClient(), aniList.url("/").toString())
        val recommendations = RecommendationRepository(
            container.suwayomiApi, api, File(app.cacheDir, "test-recommendations.json"), container.appScope,
        )
        val covers = CoverRepository(
            container.suwayomiApi,
            CoversApi(ClipsHttp(container.prefs, container.httpClient)),
            recommendations,
            api,
            container.covers,
            container.appScope,
        )
        replace("aniListApi", api)
        replace("recommendations", recommendations)
        replace("ownCovers", covers)
    }

    private fun replace(field: String, value: Any) {
        AppContainer::class.java.getDeclaredField(field).apply { isAccessible = true }.set(app.container, value)
    }

    @After
    fun tearDown() {
        app.container.db.closeOnceOpen()
        suwayomi.stop()
        aniList.shutdown()
    }

    private fun volumes(count: Int) {
        suwayomi.volumes = (1..count).joinToString(",", "[", "]") {
            """{"volume":"$it","covers":[{"locale":"ja","imageUrl":"/api/clips/volumes/u/v$it"}],"chapters":[$it,$it]}"""
        }
    }

    private fun clip(): String {
        runBlocking {
            app.container.clips.save(
                ClipDraft(1, "Vagabond", 7, "Cap. 7", 2, 10, Area(0f, 0f, 1f, 1f), 400, 500, ByteArray(8)),
            )
        }
        waitFor { suwayomi.clips.isNotEmpty() }
        return suwayomi.clips.keys.single()
    }

    private fun open(justRead: Int? = null): ActivityController<EndingActivity> = Robolectric
        .buildActivity(EndingActivity::class.java, EndingActivity.createIntent(app, 1, "Vagabond", justRead))
        .setup().visible()

    private fun idle() = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50))

    private fun waitFor(done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 15_000
        while (!done() && System.currentTimeMillis() < deadline) {
            idle()
            Thread.sleep(10)
        }
        assertTrue(done())
    }

    private fun View.all(): List<View> =
        listOf(this) + ((this as? ViewGroup)?.let { group -> (0 until group.childCount).flatMap { group.getChildAt(it).all() } }.orEmpty())

    /** Every row of the page, as if the screen were as tall as all of them. */
    private fun Activity.page(): List<View> {
        val list = findViewById<RecyclerView>(R.id.list)
        list.measure(
            View.MeasureSpec.makeMeasureSpec(list.width, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(40_000, View.MeasureSpec.EXACTLY),
        )
        list.layout(0, 0, list.width, 40_000)
        return list.all().filter { view ->
            generateSequence(view) { it.parent as? View }.takeWhile { it !== list }.all { it.visibility == View.VISIBLE }
        }
    }

    private fun Activity.texts() = page().filterIsInstance<TextView>().map { it.text.toString().replace('\u00a0', ' ') }
    private fun Activity.has(text: String) = text in texts()
    private fun Activity.button(text: String) = page().filterIsInstance<Button>().first { it.text.toString() == text }
    private fun Activity.strips() = page().filterIsInstance<FriezeStrip>()
    private fun Activity.tiles() = page().filterIsInstance<ClipRowView>().flatMap { it.all() }.filterIsInstance<ClipTile>()

    private fun library() {
        suwayomi.mangas[2] = "Monster"
        suwayomi.firstUnread[2] = 20
        suwayomi.mangas[3] = "Started"
        suwayomi.latestRead[3] = 30
    }

    @Test
    fun `the page has every section`() {
        library()
        volumes(2)
        val clipId = clip()
        recommended = listOf("Unknown", "Started", "Monster", "Vagabond")
        val activity = open().get()
        waitFor { activity.has("Cambiar la portada") && activity.has("Y ahora") && activity.strips().size == 2 }

        assertTrue(activity.has("Has terminado Vagabond, de Inoue."))
        assertTrue(activity.texts().any { it.startsWith("2 capítulos en 3 días.") })
        assertTrue(activity.has("De tomo en tomo"))
        val strips = activity.strips()
        assertTrue(strips[0].contentDescription.toString().matches(Regex("Tomo 1\\. El .+\\.")))
        // Equally fast: the later one opens.
        assertTrue(strips[1].isSelected)
        assertTrue(activity.has("Tomo 2"))
        strips[0].performClick()
        assertTrue(activity.has("Tomo 1"))

        assertTrue(activity.has("Lo que recortaste"))
        assertEquals("Usar de portada", activity.tiles().single().note)
        activity.tiles().single().performClick()
        val picker = shadowOf(activity).nextStartedActivityForResult.intent
        assertEquals(CoverActivity::class.java.name, picker.component!!.className)
        assertTrue(picker.extras!!.keySet().any { picker.extras!!.getString(it) == clipId })

        assertTrue(activity.has("Lo recomiendan los lectores de este, y ya lo tienes en tu biblioteca sin empezar."))
        assertTrue(activity.has("Monster"))
        assertTrue(activity.has("Unknown"))
        assertTrue(!activity.has("Started"))
        activity.button("Empezar a leer").performClick()
        assertEquals(ReaderActivity::class.java.name, shadowOf(activity).nextStartedActivity.component!!.className)

        activity.button("Releer desde el principio").performClick()
        assertEquals(7, shadowOf(activity).nextStartedActivity.getIntExtra("chapter_id", 0))
    }

    @Test
    fun `what is hidden is not suggested and the rest is previewed`() {
        suwayomi.globalMetas["${Recommender.HIDDEN_MEDIA_PREFIX}100"] = "{}"
        recommended = listOf("Hidden", "Other")
        val activity = open().get()
        waitFor { activity.has("Y ahora") }
        assertTrue(activity.has("Other"))
        assertTrue(!activity.has("Hidden"))
        assertTrue(activity.has("Lo recomiendan los lectores de este."))
        activity.button("Ver más").performClick()
        idle()
        assertNotNull(activity.supportFragmentManager.findFragmentByTag("discover_preview"))
    }

    @Test
    fun `a sequel goes ahead of the recommendations`() {
        library()
        sequels = listOf("Started", "Sequel")
        recommended = listOf("Monster", "Other")
        val activity = open().get()
        waitFor { activity.has("Y ahora") }
        assertTrue(activity.has("La historia sigue aquí."))
        assertTrue(activity.has("Sequel"))
        assertTrue(!activity.has("Started"))
        assertTrue(activity.has("Monster"))
        assertTrue(activity.has("Other"))
    }

    @Test
    fun `an owned sequel is enough for the section, and can be started`() {
        library()
        sequels = listOf("Monster")
        val activity = open().get()
        waitFor { activity.has("Y ahora") }
        assertTrue(activity.has("La historia sigue aquí, y ya lo tienes en tu biblioteca sin empezar."))
        activity.button("Empezar a leer").performClick()
        assertEquals(ReaderActivity::class.java.name, shadowOf(activity).nextStartedActivity.component!!.className)
    }

    @Test
    fun `without volumes, clippings or recommendations their sections are not there`() {
        suwayomi.volumesStatus = 502
        val activity = open().get()
        waitFor { activity.has("Releer desde el principio") }
        assertTrue(activity.has("Fin") || activity.page().any { it.contentDescription == "Fin" })
        assertTrue(!activity.has("De tomo en tomo"))
        assertTrue(!activity.has("Lo que recortaste"))
        assertTrue(!activity.has("Y ahora"))
    }

    @Test
    fun `a manga outside the library cannot change its cover`() {
        suwayomi.notInLibrary += 1
        clip()
        val activity = open().get()
        waitFor { activity.has("Releer desde el principio") }
        assertTrue(!activity.has("Cambiar la portada"))
        assertNull(activity.tiles().single().note)
        activity.tiles().single().performClick()
        assertNull(shadowOf(activity).nextStartedActivityForResult)
    }

    @Test
    fun `a series not finished opens the ficha`() {
        suwayomi.chapters.getValue(8).isRead = false
        val activity = open().get()
        waitFor { activity.isFinishing }
        val started = shadowOf(activity).nextStartedActivity
        assertEquals(MangaDetailActivity::class.java.name, started.component!!.className)
        assertTrue(started.flags and Intent.FLAG_ACTIVITY_CLEAR_TOP != 0)
    }

    @Test
    fun `the chapter just read counts before it is saved`() {
        suwayomi.chapters.getValue(8).isRead = false
        val activity = open(justRead = 8).get()
        waitFor { activity.has("Releer desde el principio") }
        assertTrue(!activity.isFinishing)
    }

    @Test
    fun `a rotation does not ask for everything again`() {
        val controller = open()
        waitFor { controller.get().has("Releer desde el principio") }
        val asked = suwayomi.operations.size
        controller.recreate()
        waitFor { controller.get().has("Releer desde el principio") }
        assertEquals(asked, suwayomi.operations.size)
    }

    @Test
    fun `with many volumes only those on screen hold a picture`() {
        volumes(60)
        val activity = open().get()
        waitFor { activity.has("Releer desde el principio") }
        waitFor { activity.strips().let { strips -> strips.size == 60 && strips.any { it.key != null } } }
        assertTrue(activity.strips().count { it.key != null } < 30)
    }

    private fun reader(mode: ReaderMode, chapterId: Int = 8): ReaderActivity {
        val settings = app.container.prefs.readerSettings
        app.container.prefs.readerSettings =
            settings.copy(mangaOverrides = mapOf(1 to MangaReaderOverride(mode = mode)))
        val intent = ReaderActivity.createIntent(app, 1, "Vagabond", chapterId)
        val activity = Robolectric.buildActivity(ReaderActivity::class.java, intent).setup().visible().get()
        waitFor { activity.view() != null }
        return activity
    }

    private fun ReaderActivity.view(): View? = findViewById<ViewGroup>(R.id.reader_container).getChildAt(0)

    private fun ReaderActivity.settled() {
        waitFor { "Manga" in suwayomi.operations }
        repeat(20) {
            idle()
            Thread.sleep(10)
        }
    }

    @Test
    fun `passing the last page of a finished series opens the ending once, with the progress saved`() {
        suwayomi.chapters.getValue(8).apply { isRead = false }
        val activity = reader(ReaderMode.SINGLE_PAGE)
        activity.settled()
        val view = activity.view() as PagedReaderView
        repeat(3) {
            view.step(1)
            idle()
        }
        assertNull(shadowOf(activity).nextStartedActivity)
        view.step(1)
        view.step(1)
        idle()
        val started = shadowOf(activity).nextStartedActivity
        assertEquals(EndingActivity::class.java.name, started.component!!.className)
        assertEquals(8, started.getIntExtra("just_read", 0))
        assertNull(shadowOf(activity).nextStartedActivity)
        assertEquals(3, (view.getChildAt(0) as ViewPager2).currentItem)
        waitFor { suwayomi.chapters.getValue(8).isRead }
    }

    @Test
    fun `a swipe onto the end panel opens the ending and leaves the last page`() {
        val activity = reader(ReaderMode.SINGLE_PAGE)
        activity.settled()
        val view = activity.view() as PagedReaderView
        view.goToPage(3)
        idle()
        val pager = view.getChildAt(0) as ViewPager2
        pager.setCurrentItem(4, true)
        waitFor { pager.currentItem == 3 }
        assertEquals(EndingActivity::class.java.name, shadowOf(activity).nextStartedActivity.component!!.className)
        assertNull(shadowOf(activity).nextStartedActivity)
    }

    /** The end panel of the cascade, which is the last row. */
    private fun ReaderActivity.panel(): List<View> {
        val list = (view() as ViewGroup).getChildAt(0) as RecyclerView
        list.scrollToPosition(list.adapter!!.itemCount - 1)
        idle()
        return list.all()
    }

    private fun ReaderActivity.panelText(id: Int) = panel().firstOrNull { it.id == id }?.let { (it as TextView).text.toString() }

    @Test
    fun `the cascade offers the ending with a button`() {
        val activity = reader(ReaderMode.CASCADE)
        waitFor { activity.panelText(R.id.btn_next_chapter) == "Ver el final" }
        assertEquals("Has terminado Vagabond.", activity.panelText(R.id.next_title))
        assertEquals("Fin", activity.panelText(R.id.next_mark))
        assertNull(shadowOf(activity).nextStartedActivity)
        activity.panel().first { it.id == R.id.btn_next_chapter }.performClick()
        assertEquals(EndingActivity::class.java.name, shadowOf(activity).nextStartedActivity.component!!.className)
    }

    @Test
    fun `a series that is not over has no more chapters`() {
        suwayomi.statuses[1] = "ONGOING"
        val activity = reader(ReaderMode.CASCADE)
        activity.settled()
        assertEquals("No hay más", activity.panelText(R.id.next_mark))
        assertEquals(View.GONE, activity.panel().first { it.id == R.id.btn_next_chapter }.visibility)
    }

    @Test
    fun `the ficha links to the closing page of a finished series`() {
        val ficha = Robolectric
            .buildActivity(MangaDetailActivity::class.java, MangaDetailActivity.createIntent(app, 1, "Vagabond"))
            .setup().visible().get()
        waitFor { ficha.findViewById<View>(R.id.btn_ending)?.visibility == View.VISIBLE }
        ficha.findViewById<View>(R.id.btn_ending).performClick()
        assertEquals(EndingActivity::class.java.name, shadowOf(ficha).nextStartedActivity.component!!.className)
    }
}
