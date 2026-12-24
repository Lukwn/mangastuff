package com.lukwn.lectormanga

import android.graphics.Bitmap
import android.graphics.Color
import android.os.Looper
import android.view.View
import android.widget.TextView
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.ui.RootActivity
import com.lukwn.lectormanga.ui.home.HomeAdapter
import com.lukwn.lectormanga.ui.home.HomeRow
import com.lukwn.lectormanga.ui.widget.OneInkView
import java.io.File
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Home with «Descubrir» full, from simulated AniList data. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [26, 34], application = LectorMangaApp::class)
class DiscoverScreenTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()
    private val aniList = MockWebServer()
    private var banner = true

    private val long = "I Was Reincarnated as the Strongest Villainess and Now the Seven Kingdoms Will Not Leave Me Alone"

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
        app.container.prefs.lastUpdateCheckMs = System.currentTimeMillis()
        app.container.prefs.notifyNewChapters = false
        File(app.cacheDir, CACHE).delete()

        suwayomi.mangas[1] = "Vagabond"
        suwayomi.mangaMetas[1] = mapOf("lector.anilistId" to "100")
        suwayomi.chapters[1] = FakeSuwayomi.FakeChapter(1, 1, "Capítulo 1", isRead = true, lastReadAtSeconds = 1000)
        suwayomi.latestRead[1] = 1
        suwayomi.lastRead[1] = 1

        aniList.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = respond(request.body.readUtf8())
        }
        aniList.start()
        val api = AniListApi(OkHttpClient(), aniList.url("/").toString())
        val container = app.container
        val recommendations = RecommendationRepository(
            container.suwayomiApi, api, File(app.cacheDir, CACHE), container.appScope,
        )
        for ((name, value) in listOf("aniListApi" to api, "recommendations" to recommendations)) {
            AppContainer::class.java.getDeclaredField(name).apply { isAccessible = true }.set(container, value)
        }
    }

    @After
    fun tearDown() {
        app.container.db.closeOnceOpen()
        suwayomi.stop()
        aniList.shutdown()
    }

    private fun media(id: Int): String {
        val title = if (id % 3 == 0) "$long $id" else "Manga $id"
        val art = if (banner) ""","bannerImage":"http://127.0.0.1:1/banner.jpg"""" else ""
        return """{"id":$id,"title":{"romaji":"$title"},"format":"MANGA","status":"FINISHED","volumes":12,
            "averageScore":90,"countryOfOrigin":"JP","genres":["Action","Drama"],"coverImage":{"color":"#c83a28"},
            "staff":{"edges":[{"role":"Story & Art","node":{"id":1,"name":{"full":"Someone"}}}]}$art}"""
    }

    private fun respond(body: String): MockResponse {
        fun page(ids: IntRange) = """{"media":[${ids.joinToString(",") { media(it) }}]}"""
        val data = when (Regex("""query (\w+)""").find(body)!!.groupValues[1]) {
            "RecommendationGraph" -> {
                val nodes = (201..220).joinToString(",") {
                    """{"rating":${300 - it},"mediaRecommendation":{"id":$it,"type":"MANGA","format":"MANGA"}}"""
                }
                """{"page":{"media":[{"id":100,"recommendations":{"nodes":[$nodes]}}]}}"""
            }
            "MediaById" -> """{"page":${page(201..220)}}"""
            "DiscoverHome" -> """{"trending":${page(301..330)},"newReleases":${page(401..430)}}"""
            else -> """{}"""
        }
        return MockResponse().setBody("""{"data":$data}""")
    }

    private fun waitFor(done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 15_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        assertTrue(done())
    }

    /** Opens Home and binds every row of «Descubrir». */
    private fun openHome(wide: Boolean) {
        val root = Robolectric.buildActivity(RootActivity::class.java).setup().visible()
        val list = root.get().findViewById<RecyclerView>(R.id.recycler)
        val adapter = list.adapter as HomeAdapter
        waitFor { adapter.currentList.any { it is HomeRow.Links } }

        val rows = adapter.currentList
        assertEquals(6, rows.filterIsInstance<HomeRow.Covers>().first().cards.size)
        assertEquals(1, rows.filterIsInstance<HomeRow.Spread>().single().blocks.size)
        assertEquals(if (wide) 5 else 9, rows.filterIsInstance<HomeRow.RankRow>().size)
        assertEquals(2, rows.filterIsInstance<HomeRow.Covers>().size)

        for (row in rows.filter { it !is HomeRow.Search }) {
            val position = rows.indexOf(row)
            list.scrollToPosition(position)
            waitFor { list.findViewHolderForAdapterPosition(position) != null }
            val view = list.findViewHolderForAdapterPosition(position)!!.itemView
            assertTrue(row.toString(), view.height > 0)
            if (row is HomeRow.Lead) {
                assertEquals(row.card.title, view.findViewById<View>(R.id.lead_cover).contentDescription)
                assertEquals("Ver detalles", view.findViewById<TextView>(R.id.lead_open).text)
                val art = view.findViewById<View?>(R.id.lead_art)
                assertEquals(wide, art != null)
                if (art != null) {
                    assertEquals(if (banner) View.VISIBLE else View.GONE, art.visibility)
                    val ink = view.findViewById<View>(R.id.lead_ink)
                    assertEquals(if (banner) View.GONE else View.VISIBLE, ink.visibility)
                }
            }
        }
        assertNotNull(rows.filterIsInstance<HomeRow.Lead>().single())
        root.pause().stop().destroy()
    }

    @Test
    @Config(qualifiers = "w360dp-h640dp")
    fun onAPhoneWithIllustrations() = openHome(wide = false)

    @Test
    @Config(qualifiers = "w800dp-h1280dp")
    fun onATabletWithoutIllustrations() {
        banner = false
        openHome(wide = true)
    }

    @Test
    @Config(qualifiers = "w1280dp-h800dp")
    fun onAWideTabletWithIllustrations() = openHome(wide = true)

    @Test
    @Config(qualifiers = "w360dp-h640dp")
    fun leavingACatalogueGoesBackToDiscover() {
        val root = Robolectric.buildActivity(RootActivity::class.java).setup().visible()
        val list = root.get().findViewById<RecyclerView>(R.id.recycler)
        val adapter = list.adapter as HomeAdapter
        waitFor { adapter.currentList.any { it is HomeRow.Links } }
        list.scrollToPosition(adapter.itemCount - 1)
        waitFor { list.findViewById<View>(R.id.link_score) != null }
        list.findViewById<View>(R.id.link_score).performClick()
        waitFor { adapter.currentList.none { it is HomeRow.Links } }
        root.get().onBackPressedDispatcher.onBackPressed()
        waitFor { adapter.currentList.any { it is HomeRow.Links } }
        waitFor {
            val first = (list.layoutManager as LinearLayoutManager).findFirstVisibleItemPosition()
            (adapter.currentList.getOrNull(first) as? HomeRow.Title)?.text == "Descubrir"
        }
        root.pause().stop().destroy()
    }

    @Test
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun aCoverIsPrintedInOneInk() {
        val file = File(app.cacheDir, "ink-cover.png")
        val cover = Bitmap.createBitmap(200, 300, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.RED) }
        file.outputStream().use { cover.compress(Bitmap.CompressFormat.PNG, 100, it) }
        val view = OneInkView(app)
        view.show("file://${file.absolutePath.replace('\\', '/')}")
        waitFor { view.isPrinted }
    }

    private companion object {
        const val CACHE = "recommendations-screen-test.json"
    }
}
