package com.lukwn.lectormanga

import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.covers.CoverRepository
import com.lukwn.lectormanga.data.covers.CoversApi
import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.discover.Recommender
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.data.clips.ClipsHttp
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import com.lukwn.lectormanga.ui.manga.VolumeViewState
import java.io.File
import java.time.Duration
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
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

/** The manga page by volumes. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [26, 34], application = LectorMangaApp::class, qualifiers = "w360dp-h2000dp")
class MangaVolumesTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()
    private val aniList = MockWebServer()

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
        fakeAniList()
        suwayomi.mangas[1] = "Vagabond"
        suwayomi.mangaMetas[1] = mapOf(Recommender.ANILIST_ID_META to "30")
        for (id in 1..6) {
            suwayomi.chapters[id] =
                FakeSuwayomi.FakeChapter(id, 1, "Capítulo $id", number = id.toDouble(), isRead = id <= 3)
        }
        suwayomi.volumes = """[{"volume":"1","chapters":[1,3]},{"volume":"2","chapters":[4,6]}]"""
    }

    /** Neither the titles of the volumes nor the similar mangas are asked to the real one. */
    private fun fakeAniList() {
        aniList.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) =
                MockResponse().setBody("{\"data\":{\"page\":{\"media\":[]}}}")
        }
        aniList.start()
        val container = app.container
        val api = AniListApi(OkHttpClient(), aniList.url("/").toString())
        val recommendations = RecommendationRepository(
            container.suwayomiApi, api, File(app.cacheDir, "recommendations-test.json"), container.appScope,
        )
        val covers = CoverRepository(
            container.suwayomiApi,
            CoversApi(ClipsHttp(container.prefs, container.httpClient)),
            recommendations,
            api,
            container.covers,
            container.appScope,
        )
        for ((name, value) in listOf("recommendations" to recommendations, "ownCovers" to covers)) {
            AppContainer::class.java.getDeclaredField(name).apply { isAccessible = true }.set(container, value)
        }
    }

    @After
    fun tearDown() {
        app.container.db.closeOnceOpen()
        suwayomi.stop()
        aniList.shutdown()
    }

    private fun open(): ActivityController<MangaDetailActivity> = Robolectric
        .buildActivity(MangaDetailActivity::class.java, MangaDetailActivity.createIntent(app, 1, "Vagabond"))
        .setup().visible()

    private fun waitFor(done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 15_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        assertTrue(done())
    }

    private fun View.all(): List<View> = listOf(this) +
        ((this as? ViewGroup)?.let { group -> (0 until group.childCount).flatMap { group.getChildAt(it).all() } }
            .orEmpty())

    private fun ActivityController<MangaDetailActivity>.view(id: Int): View? = get().findViewById(id)

    private fun ActivityController<MangaDetailActivity>.shows(id: Int) = view(id)?.visibility == View.VISIBLE

    private fun ActivityController<MangaDetailActivity>.text(id: Int) = (view(id) as? TextView)?.text?.toString()

    /** The chapter numbers of the rows, in the order they are in. */
    private fun ActivityController<MangaDetailActivity>.rows(): List<String> {
        val list = view(R.id.rv_chapters) as RecyclerView
        return (0 until list.childCount).map(list::getChildAt).sortedBy { it.top }
            .mapNotNull { it.findViewById<TextView>(R.id.chapter_number)?.text?.toString() }
    }

    private fun ActivityController<MangaDetailActivity>.volume(description: String): View? =
        view(R.id.rv_volumes)?.all()?.firstOrNull { it.contentDescription == description }

    @Test
    fun `opens by volumes on the one with the next chapter, and another can be chosen`() {
        val page = open()
        waitFor { page.rows() == listOf("4", "5", "6") && page.volume("Tomo 1, leído") != null }
        assertEquals("Tomo 2", page.text(R.id.volume_title))
        assertEquals("Capítulos 4 a 6", page.text(R.id.volume_caption))
        assertEquals("Empezar el tomo", page.text(R.id.btn_volume_read))
        assertTrue(page.view(R.id.tab_volumes)!!.isSelected)
        assertFalse(page.shows(R.id.btn_sort))
        assertFalse(page.shows(R.id.chapter_chips))

        page.volume("Tomo 1, leído")!!.performClick()
        waitFor { page.rows() == listOf("1", "2", "3") }
        assertEquals("Releer el tomo", page.text(R.id.btn_volume_read))
        assertFalse(page.shows(R.id.btn_volume_mark_read))

        // The chosen one stays when the screen is recreated.
        page.recreate()
        waitFor { page.rows() == listOf("1", "2", "3") && page.text(R.id.volume_title) == "Tomo 1" }

        waitFor { page.volume("Tomo 2, sin leer") != null }
        page.volume("Tomo 2, sin leer")!!.performClick()
        waitFor { page.text(R.id.volume_title) == "Tomo 2" }
        page.view(R.id.btn_volume_mark_read)!!.performClick()
        waitFor { (4..6).all { suwayomi.chapters.getValue(it).isRead } && !page.shows(R.id.btn_volume_mark_read) }
        assertEquals("Tomo 2", page.text(R.id.volume_title))
    }

    @Test
    fun `the tab changes the view and it is remembered`() {
        val first = open()
        waitFor { first.rows() == listOf("4", "5", "6") }
        first.view(R.id.tab_chapters)!!.performClick()
        waitFor { first.rows() == listOf("6", "5", "4", "3", "2", "1") }
        assertTrue(first.view(R.id.rv_volumes) == null)
        assertTrue(first.shows(R.id.btn_sort))
        assertFalse(app.container.prefs.mangaByVolume)
        first.pause().stop().destroy()

        val second = open()
        waitFor { second.shows(R.id.tab_volumes) }
        assertEquals(listOf("6", "5", "4", "3", "2", "1"), second.rows())
        second.view(R.id.tab_volumes)!!.performClick()
        waitFor { second.rows() == listOf("4", "5", "6") }
        assertTrue(app.container.prefs.mangaByVolume)
    }

    @Test
    fun `without volumes the page is as it was`() {
        suwayomi.volumes = "[]"
        val page = open()
        waitFor { page.rows().size == 6 && suwayomi.clipRequests.any { it.startsWith("GET /volumes?") } }
        assertFalse(page.shows(R.id.tab_volumes))
        assertTrue(page.view(R.id.rv_volumes) == null)
        assertTrue(page.shows(R.id.btn_sort))
        assertTrue(page.shows(R.id.chapter_chips))
    }

    @Test
    fun `volumes arriving late or with the list scrolled only add their tab`() {
        fun arrives(afterMs: Long, scrolled: Boolean): Boolean {
            val state = VolumeViewState()
            state.showsVolumes(preferred = true, available = false, scrolled = false)
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(afterMs))
            return state.showsVolumes(preferred = true, available = true, scrolled = scrolled)
        }
        assertTrue(arrives(1_000, scrolled = false))
        assertFalse(arrives(3_000, scrolled = false))
        assertFalse(arrives(1_000, scrolled = true))
    }

    @Test
    @Config(qualifiers = "w360dp-h640dp")
    fun `the place in the list survives a rotation`() {
        for (id in 7..60) {
            suwayomi.chapters[id] = FakeSuwayomi.FakeChapter(id, 1, "Capítulo $id", number = id.toDouble())
        }
        suwayomi.volumes = """[{"volume":"1","chapters":[1,3]},{"volume":"2","chapters":[4,60]}]"""
        val page = open()
        // The header, the volumes and the 57 chapters of the open one.
        waitFor { (page.view(R.id.rv_chapters) as RecyclerView).adapter?.itemCount == 59 }
        (page.view(R.id.rv_chapters) as RecyclerView).scrollToPosition(40)
        waitFor { "42" in page.rows() }

        page.recreate()
        waitFor { "42" in page.rows() }
    }
}
