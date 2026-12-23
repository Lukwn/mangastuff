package com.lukwn.lectormanga

import android.content.Intent
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.CompoundButton
import android.widget.TextView
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.discover.Recommender
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.ui.author.AuthorActivity
import com.lukwn.lectormanga.ui.browse.GlobalSearchActivity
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

/** Everything an author has made. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [26, 34], application = LectorMangaApp::class, qualifiers = "w360dp-h2000dp")
class AuthorScreenTest {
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
        manga(1, "Death Note", aniListId = 30, unread = 2)
        manga(2, "Bakuman", aniListId = 40, unread = 0)
        suwayomi.authors[1] = "Takeshi Obata"
        suwayomi.chapters[9] = FakeSuwayomi.FakeChapter(9, 1, "Capítulo 40", number = 40.0, isRead = true)
        suwayomi.latestRead[1] = 9
    }

    private fun manga(id: Int, title: String, aniListId: Int?, unread: Int) {
        suwayomi.mangas[id] = title
        suwayomi.unreadCounts[id] = unread
        val value = aniListId?.toString() ?: "none:${System.currentTimeMillis() / 86_400_000L}"
        suwayomi.mangaMetas[id] = mapOf(Recommender.ANILIST_ID_META to value)
    }

    private fun fakeAniList() {
        aniList.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val body = request.body.readUtf8()
                val response = MockResponse()
                return when {
                    "MangaStaff" in body -> {
                        asked += "manga"
                        if (failing) return response.setResponseCode(500)
                        response.setBody(
                            """{"data":{"media":{"staff":{"edges":[
                                {"role":"Story","node":{"id":1,"name":{"full":"Tsugumi Ohba"}}},
                                {"role":"Art","node":{"id":2,"name":{"full":"Takeshi Obata","native":"小畑健"}}},
                                {"role":"Translator","node":{"id":3,"name":{"full":"Someone Else"}}}]}}}}""",
                        )
                    }
                    "AuthorWorks" in body -> {
                        val writer = "\"id\":1,\"page\"" in body
                        asked += if (writer) "writer" else "artist"
                        val name = if (writer) "Tsugumi Ohba" else "Takeshi Obata"
                        response.setBody(
                            """{"data":{"Staff":{"id":${if (writer) 1 else 2},"name":{"full":"$name"},"yearsActive":[1988],
                                "staffMedia":{"pageInfo":{"hasNextPage":false},"edges":[
                                ${work(30, "Death Note", "Art", 2003)},
                                ${work(50, "Hikaru no Go", "Art", 1998)},
                                ${work(40, "Bakuman", "Story & Art", 2008)}]}}}}""",
                        )
                    }
                    else -> response.setBody("""{"data":{"media":{"recommendations":{"nodes":[]}},"page":{"media":[]}}}""")
                }
            }
        }
        aniList.start()
        val api = AniListApi(OkHttpClient(), aniList.url("/").toString())
        replace("aniListApi", api)
        replace(
            "recommendations",
            RecommendationRepository(
                app.container.suwayomiApi, api, File(app.cacheDir, "author-test.json"), app.container.appScope,
            ),
        )
    }

    private fun work(id: Int, title: String, role: String, year: Int) =
        """{"staffRole":"$role","node":{"id":$id,"title":{"english":"$title"},"startDate":{"year":$year}}}"""

    private fun replace(field: String, value: Any) {
        AppContainer::class.java.getDeclaredField(field).apply { isAccessible = true }.set(app.container, value)
    }

    @After
    fun tearDown() {
        app.container.db.closeOnceOpen()
        suwayomi.stop()
        aniList.shutdown()
    }

    private fun open(mangaId: Int = 1, author: String? = "Takeshi Obata"): ActivityController<AuthorActivity> = Robolectric
        .buildActivity(AuthorActivity::class.java, AuthorActivity.createIntent(app, mangaId, "Death Note", author))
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

    private fun ActivityController<*>.texts(): List<String> = get().findViewById<View>(android.R.id.content).all()
        .filter { it is TextView && it.isShown }.map { (it as TextView).text.toString() }

    private fun ActivityController<*>.tap(text: String) {
        val view = get().findViewById<View>(android.R.id.content).all()
            .first { it is TextView && it.text.toString() == text }
        // A card is opened by the whole of it.
        var target: View = view
        while (target !is CompoundButton && !target.hasOnClickListeners()) target = target.parent as View
        target.performClick()
    }

    @Test
    fun `the library first, with its progress, and then the rest with year and role`() {
        val page = open()
        waitFor { "Por descubrir" in page.texts() }
        val texts = page.texts()
        assertTrue(texts.toString(), "3 obras, 2 en tu biblioteca\nEn activo desde 1988" in texts)
        assertTrue("小畑健" in texts)
        assertTrue("Vas por el 40" in texts)
        assertTrue("Leído" in texts)
        assertTrue("1998 · Dibujo" in texts)
        assertTrue(texts.indexOf("En tu biblioteca") < texts.indexOf("Por descubrir"))
        assertTrue(texts.indexOf("Por descubrir") < texts.indexOf("Hikaru no Go"))

        page.tap("Bakuman")
        val next = shadowOf(page.get()).nextStartedActivity
        assertEquals(MangaDetailActivity::class.java.name, next.component?.className)
    }

    @Test
    fun `with two creators the named one is chosen, and the other can be`() {
        val page = open()
        waitFor { "Hikaru no Go" in page.texts() }
        assertEquals(listOf("manga", "artist"), asked.toList())
        assertTrue("Tsugumi Ohba" in page.texts())

        page.tap("Tsugumi Ohba")
        waitFor { asked.lastOrNull() == "writer" && "Hikaru no Go" in page.texts() }
    }

    @Test
    fun `turning the device asks nothing again`() {
        val page = open()
        waitFor { "Hikaru no Go" in page.texts() }
        val before = asked.size
        val operations = suwayomi.operations.size
        page.recreate().visible()
        shadowOf(Looper.getMainLooper()).idle()
        assertTrue("Hikaru no Go" in page.texts())
        assertEquals(before, asked.size)
        assertEquals(operations, suwayomi.operations.size)
    }

    @Test
    fun `not on AniList, it says so and offers the sources`() {
        manga(1, "Death Note", aniListId = null, unread = 0)
        val page = open()
        waitFor { "AniList no tiene fichado a este autor." in page.texts() }
        page.tap("Buscar «Takeshi Obata» en las fuentes")
        val next: Intent = shadowOf(page.get()).nextStartedActivity
        assertEquals(GlobalSearchActivity::class.java.name, next.component?.className)
    }

    @Test
    fun `an error can be retried`() {
        failing = true
        val page = open()
        waitFor { "Reintentar" in page.texts() }
        failing = false
        page.tap("Reintentar")
        waitFor { "Hikaru no Go" in page.texts() }
    }

    @Test
    fun `the author on the manga page opens it`() {
        val page = Robolectric
            .buildActivity(MangaDetailActivity::class.java, MangaDetailActivity.createIntent(app, 1, "Death Note"))
            .setup().visible()
        waitFor { page.get().findViewById<View>(R.id.manga_author)?.isClickable == true }
        val line = page.get().findViewById<View>(R.id.manga_author)
        assertEquals("Ver todo lo de Takeshi Obata", line.contentDescription)
        line.performClick()
        val next = shadowOf(page.get()).nextStartedActivity
        assertEquals(AuthorActivity::class.java.name, next.component?.className)
    }
}
