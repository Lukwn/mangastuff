package com.lukwn.lectormanga

import android.app.Activity
import android.os.Looper
import android.view.View
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.TextView
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.covers.CoverRepository
import com.lukwn.lectormanga.data.covers.CoversApi
import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.data.clips.ClipsHttp
import com.lukwn.lectormanga.ui.RootActivity
import com.lukwn.lectormanga.ui.browse.GlobalSearchActivity
import com.lukwn.lectormanga.ui.browse.SourceCatalogActivity
import com.lukwn.lectormanga.ui.history.HistoryActivity
import com.lukwn.lectormanga.ui.home.HomeAdapter
import com.lukwn.lectormanga.ui.home.HomeRow
import com.lukwn.lectormanga.ui.widget.FlowGroup
import com.lukwn.lectormanga.ui.widget.NavBar
import java.io.File
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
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

/** Turning the screen creates it again: every list stays where it was, with what it had. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [26, 34], application = LectorMangaApp::class, qualifiers = "w360dp-h640dp")
class RotationTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()
    private val aniList = MockWebServer()

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
        app.container.prefs.lastUpdateCheckMs = System.currentTimeMillis()
        app.container.prefs.notifyNewChapters = false
        fakeAniList()
    }

    private fun fakeAniList() {
        val shelves = listOf("trending", "newReleases").withIndex()
            .joinToString(",") { (shelf, name) ->
                val media = (1..30).joinToString(",") { """{"id":${shelf * 100 + it},"title":{"romaji":"$name $it"}}""" }
                """"$name":{"media":[$media]}"""
            }
        aniList.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = MockResponse().setBody("""{"data":{$shelves}}""")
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
        val fakes = listOf("aniListApi" to api, "recommendations" to recommendations, "ownCovers" to covers)
        for ((name, value) in fakes) {
            AppContainer::class.java.getDeclaredField(name).apply { isAccessible = true }.set(container, value)
        }
    }

    @After
    fun tearDown() {
        app.container.db.closeOnceOpen()
        suwayomi.stop()
        aniList.shutdown()
    }

    private fun idle() = shadowOf(Looper.getMainLooper()).idle()

    private fun waitFor(done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 15_000
        while (!done() && System.currentTimeMillis() < deadline) {
            idle()
            Thread.sleep(10)
        }
        assertTrue(done())
    }

    /** Lets whatever is still on its way arrive. */
    private fun settle() = repeat(30) {
        idle()
        Thread.sleep(10)
    }

    private fun <T : Activity> ActivityController<T>.list(id: Int = R.id.recycler): RecyclerView =
        get().findViewById(id)

    private fun RecyclerView.rows() = adapter?.itemCount ?: 0

    /** The first row on screen and how far it has gone up. */
    private fun RecyclerView.place(): Pair<Int, Int> {
        val layout = layoutManager as LinearLayoutManager
        val first = layout.findFirstVisibleItemPosition()
        return first to (layout.findViewByPosition(first)?.top ?: 0)
    }

    private fun RecyclerView.scrollTo(position: Int): Pair<Int, Int> {
        (layoutManager as LinearLayoutManager).scrollToPositionWithOffset(position, -20)
        waitFor { place().first >= position - 3 }
        settle()
        assertTrue(place().first > 0)
        return place()
    }

    private fun <T : Activity> ActivityController<T>.assertPlaceAfterRotation(place: Pair<Int, Int>, id: Int = R.id.recycler) {
        recreate()
        waitFor { list(id).place() == place }
        // Nothing arriving later moves it.
        settle()
        assertEquals(place, list(id).place())
    }

    private fun openTab(tab: Int): ActivityController<RootActivity> {
        val root = Robolectric.buildActivity(RootActivity::class.java).setup().visible()
        root.get().findViewById<NavBar>(R.id.nav).onSelect?.invoke(tab)
        idle()
        return root
    }

    private fun addMangas(count: Int) {
        for (id in 1..count) suwayomi.mangas[id] = "Manga %03d".format(id)
    }

    @Test
    fun `home keeps its place`() {
        addMangas(12)
        for (id in 1..12) {
            suwayomi.chapters[id] = FakeSuwayomi.FakeChapter(id, id, "Capítulo 1", lastReadAtSeconds = 1000L + id)
            suwayomi.firstUnread[id] = id
        }
        val root = openTab(R.id.nav_home)
        // The links close «Descubrir».
        waitFor { (root.list().adapter as HomeAdapter).currentList.any { it is HomeRow.Links } }
        settle()
        val rows = root.list().rows()
        val place = root.list().scrollTo(rows - 3)
        val asked = aniList.requestCount

        root.assertPlaceAfterRotation(place)
        assertEquals(rows, root.list().rows())
        assertEquals(asked, aniList.requestCount)
    }

    @Test
    fun `the library keeps its place, category and search`() {
        addMangas(90)
        suwayomi.categories[1] = "Una"
        suwayomi.categories[2] = "Otra"
        for (id in 1..90) {
            suwayomi.mangaCategories[id] = if (id <= 30) 1 else 2
            if (id % 2 == 0) suwayomi.mangas[id] += " par"
        }
        val root = openTab(R.id.nav_library)
        waitFor { root.list().rows() == 31 }
        val tabs = { root.get().findViewById<FlowGroup?>(R.id.category_tabs) }
        tabs()!!.getChildAt(1).performClick()
        waitFor { root.list().rows() == 61 }
        root.get().findViewById<EditText>(R.id.search_input).setText("par")
        waitFor { root.list().rows() == 31 }
        val rows = root.list().rows()
        settle()
        val place = root.list().scrollTo(rows - 6)

        root.assertPlaceAfterRotation(place)
        assertEquals(rows, root.list().rows())
        root.list().scrollToPosition(0)
        waitFor { root.get().findViewById<View?>(R.id.search_input) != null }
        assertEquals("par", root.get().findViewById<EditText>(R.id.search_input).text.toString())
        assertEquals(tabs()!!.getChildAt(1).id, tabs()!!.checkedId)
    }

    @Test
    fun `the sources keep their place`() {
        for (i in 10..50) suwayomi.sources += "Fuente$i" to "es"
        val root = openTab(R.id.nav_browse)
        waitFor { root.list().rows() == 43 }
        val place = root.list().scrollTo(30)

        root.assertPlaceAfterRotation(place)
    }

    @Test
    fun `the catalogue keeps its place without asking the source again`() {
        suwayomi.popularResults["Uno-es"] = (1..60).map { "Título $it" }
        val catalogue = Robolectric
            .buildActivity(
                SourceCatalogActivity::class.java,
                SourceCatalogActivity.createIntent(app, "Uno-es", "Uno", supportsLatest = true),
            )
            .setup().visible()
        waitFor { catalogue.list().rows() == 60 }
        val place = catalogue.list().scrollTo(30)

        catalogue.assertPlaceAfterRotation(place)
        assertEquals(60, catalogue.list().rows())
        assertEquals(listOf("Uno-es"), suwayomi.searchedSources.toList())
    }

    @Test
    fun `a search in a catalogue survives`() {
        suwayomi.searchResults["Uno-es"] = listOf("Encontrado")
        val catalogue = Robolectric
            .buildActivity(
                SourceCatalogActivity::class.java,
                SourceCatalogActivity.createIntent(app, "Uno-es", "Uno", supportsLatest = true, query = "algo"),
            )
            .setup().visible()
        waitFor { catalogue.list().rows() == 1 }
        catalogue.recreate()
        settle()
        assertEquals(1, catalogue.list().rows())
        assertEquals(View.NO_ID, catalogue.get().findViewById<FlowGroup>(R.id.mode_chips).checkedId)
        assertEquals(1, suwayomi.searchedSources.size)
    }

    @Test
    fun `the global search only asks the sources that had not answered`() {
        val names = (10..21).map { "Fuente$it" }
        names.forEach {
            suwayomi.sources += it to "es"
            suwayomi.searchResults["$it-es"] = listOf("Real $it")
        }
        val last = CountDownLatch(1)
        suwayomi.onSearch = { source, _ -> if (source == "Fuente21-es") last.await(20, TimeUnit.SECONDS) }
        val search = Robolectric
            .buildActivity(GlobalSearchActivity::class.java, GlobalSearchActivity.createIntent(app, "real"))
            .setup().visible()
        fun status() = search.get().findViewById<TextView>(R.id.status_text).text.toString()
        waitFor { status().contains("(12/13)") }
        settle()
        val rows = search.list().rows()
        val place = search.list().scrollTo(rows - 8)

        search.assertPlaceAfterRotation(place)
        assertEquals(rows, search.list().rows())
        last.countDown()
        waitFor { status().startsWith("Listo · 12 resultados") }
        // The one on its way is asked again; the rest, once.
        assertEquals(
            (listOf("0") + names.map { "$it-es" } + "Fuente21-es").sorted(),
            suwayomi.searchedSources.sorted(),
        )

        val finished = search.list().scrollTo(10)
        search.assertPlaceAfterRotation(finished)
        assertTrue(status(), status().startsWith("Listo"))
        assertEquals(14, suwayomi.searchedSources.size)
    }

    private fun read(id: Int, at: LocalDateTime) {
        suwayomi.mangas[id] = "Manga $id"
        suwayomi.chapters[id] = FakeSuwayomi.FakeChapter(
            id, id, "Cap. $id", isRead = true, lastReadAtSeconds = at.atZone(ZoneId.systemDefault()).toEpochSecond(),
        )
    }

    private fun openHistory() = Robolectric.buildActivity(HistoryActivity::class.java).setup().visible()

    @Test
    fun `the history keeps its place, its pages and the month`() {
        val now = LocalDateTime.now()
        for (id in 1..150) read(id, now.minusMinutes(id.toLong()))
        read(151, now.minusMonths(1).withDayOfMonth(10))
        val history = openHistory()
        fun list() = history.list(R.id.rv_history)
        fun monthTitle() = list().findViewById<TextView?>(R.id.month_title)?.text?.toString()
        waitFor { list().findViewById<View?>(R.id.month_content)?.visibility == View.VISIBLE }
        val current = monthTitle()
        list().findViewById<View>(R.id.btn_previous_month).performClick()
        waitFor { monthTitle() != current }
        val previous = monthTitle()
        // 151 readings and their days.
        waitFor {
            list().scrollBy(0, 3000)
            list().rows() > 152
        }
        settle()
        val rows = list().rows()
        val place = list().scrollTo(100)
        val asked = suwayomi.operations.count { it == "History" }

        history.assertPlaceAfterRotation(place, R.id.rv_history)
        assertEquals(rows, list().rows())
        assertEquals(asked, suwayomi.operations.count { it == "History" })
        list().scrollToPosition(0)
        waitFor { monthTitle() == previous }
    }

    @Test
    fun `history left and turned meanwhile is read again, as much as there was`() {
        val now = LocalDateTime.now()
        for (id in 1..100) read(id, now.minusMinutes(id.toLong()))
        val history = openHistory()
        fun list() = history.list(R.id.rv_history)
        waitFor {
            list().scrollBy(0, 3000)
            list().rows() > 101
        }
        history.pause().stop()
        read(200, now)
        val asked = suwayomi.operations.count { it == "History" }
        history.recreate()
        waitFor { suwayomi.operations.count { it == "History" } > asked }
        settle()
        // The new one is in, and the pages are still there.
        assertTrue(list().rows().toString(), list().rows() > 101)
    }
}
