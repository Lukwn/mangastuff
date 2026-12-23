package com.lukwn.lectormanga

import android.content.res.Configuration
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.fragment.app.DialogFragment
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.discover.Recommender
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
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

/** The cast and the rest of the story, from the manga page. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [26, 34], application = LectorMangaApp::class, qualifiers = "w360dp-h2000dp")
class CastScreenTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()
    private val aniList = MockWebServer()
    private val asked = CopyOnWriteArrayList<String>()

    @Volatile
    private var failing = false

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
        fakeAniList()
        suwayomi.mangas[1] = "Vagabond"
        suwayomi.mangas[2] = "Monster"
        suwayomi.mangaMetas[1] = mapOf(Recommender.ANILIST_ID_META to "30")
        suwayomi.mangaMetas[2] = mapOf(Recommender.ANILIST_ID_META to "31")
    }

    private fun fakeAniList() {
        aniList.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val body = request.body.readUtf8()
                val response = MockResponse()
                return when {
                    "characters(" in body -> {
                        asked += "cast"
                        if (failing) return response.setResponseCode(500)
                        response.setBody(
                            """{"data":{"media":{"characters":{"edges":[
                                {"role":"MAIN","node":{"id":1,"name":{"full":"Takezo","native":"武蔵"},"image":{"large":"x/default.jpg"}}},
                                {"role":"BACKGROUND","node":{"id":2,"name":{"full":"Otsu"}}}]}}}}""",
                        )
                    }
                    "relations" in body -> response.setBody(
                        """{"data":{"media":{"recommendations":{"nodes":[]},"relations":{"edges":[
                            {"relationType":"SEQUEL","node":{"id":31,"type":"MANGA","title":{"english":"Monster (AniList)"}}},
                            {"relationType":"PREQUEL","node":{"id":40,"type":"MANGA","title":{"english":"Before"}}}]}}}}""",
                    )
                    else -> response.setBody("""{"data":{"page":{"media":[]}}}""")
                }
            }
        }
        aniList.start()
        val api = AniListApi(OkHttpClient(), aniList.url("/").toString())
        replace("aniListApi", api)
        replace(
            "recommendations",
            RecommendationRepository(
                app.container.suwayomiApi, api, File(app.cacheDir, "cast-test.json"), app.container.appScope,
            ),
        )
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

    private fun ActivityController<MangaDetailActivity>.page() =
        get().findViewById<View>(android.R.id.content).all()

    private fun ActivityController<MangaDetailActivity>.sheet(): List<View> {
        val sheet = get().supportFragmentManager.findFragmentByTag("cast") as? DialogFragment
        return sheet?.dialog?.window?.decorView?.all().orEmpty()
    }

    private fun List<View>.texts() = filter { it is TextView && it.isShown }.map { (it as TextView).text.toString() }

    private fun List<View>.tap(text: String) = first { it is TextView && it.text.toString() == text }.performClick()

    @Test
    fun `the story is told, with what is owned by its own title`() {
        val page = open()
        waitFor { "Secuela" in page.page().texts() }
        val texts = page.page().texts()
        assertTrue(texts.toString(), "Precuela" in texts)
        assertTrue("Monster" in texts)
        assertTrue("Monster (AniList)" !in texts)

        page.page().tap("Monster")
        val next = shadowOf(page.get()).nextStartedActivity
        assertEquals(MangaDetailActivity::class.java.name, next.component?.className)
        assertEquals(2, next.getIntExtra("manga_id", 0))
    }

    @Test
    fun `the cast, in its two groups`() {
        val page = open()
        waitFor { "Secuela" in page.page().texts() }
        page.page().tap("Reparto")
        waitFor { "Otsu" in page.sheet().texts() }
        val texts = page.sheet().texts()
        assertTrue(texts.toString(), texts.indexOf("Protagonistas") < texts.indexOf("Takezo"))
        assertTrue(texts.indexOf("Takezo") < texts.indexOf("Secundarios"))
        assertTrue("武蔵" in texts)
    }

    @Test
    fun `turned without being created again, more faces fit in a row`() {
        val page = open()
        waitFor { "Secuela" in page.page().texts() }
        page.page().tap("Reparto")
        waitFor { "Otsu" in page.sheet().texts() }
        val list = page.sheet().first { it is RecyclerView } as RecyclerView
        val columns = { (list.layoutManager as GridLayoutManager).spanCount }
        assertEquals(3, columns())
        val sheet = page.get().supportFragmentManager.findFragmentByTag("cast")!!
        val wide = Configuration(sheet.resources.configuration).apply { screenWidthDp = 800 }
        @Suppress("DEPRECATION")
        sheet.resources.updateConfiguration(wide, sheet.resources.displayMetrics)
        sheet.onConfigurationChanged(wide)
        assertEquals(5, columns())
    }

    @Test
    fun `an error can be retried`() {
        failing = true
        val page = open()
        waitFor { "Secuela" in page.page().texts() }
        page.page().tap("Reparto")
        waitFor { "Reintentar" in page.sheet().texts() }
        failing = false
        page.sheet().tap("Reintentar")
        waitFor { "Takezo" in page.sheet().texts() }
    }

    @Test
    fun `not on AniList, it says so`() {
        suwayomi.mangaMetas[1] =
            mapOf(Recommender.ANILIST_ID_META to "none:${System.currentTimeMillis() / 86_400_000L}")
        val page = open()
        waitFor { page.page().texts().contains("Reparto") }
        page.page().tap("Reparto")
        waitFor { "AniList no tiene el reparto de este manga." in page.sheet().texts() }
        assertTrue(asked.isEmpty())
    }
}
