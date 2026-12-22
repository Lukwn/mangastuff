package com.lukwn.lectormanga

import android.app.NotificationManager
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.work.ListenableWorker
import androidx.work.testing.TestListenableWorkerBuilder
import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.data.network.ChapterManga
import com.lukwn.lectormanga.data.network.ChapterWithManga
import com.lukwn.lectormanga.data.notify.NewChaptersWorker
import com.lukwn.lectormanga.ui.history.HistoryRow
import com.lukwn.lectormanga.ui.history.HistoryRows
import java.io.File
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = LectorMangaApp::class)
class DiscoverAndNewsTest {
    @get:Rule
    val temp = TemporaryFolder()

    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val container get() = app.container
    private val suwayomi = FakeSuwayomi()
    private val aniList = MockWebServer()
    private val aniListQueries = CopyOnWriteArrayList<String>()
    private lateinit var repo: RecommendationRepository
    private var now = 1_700_000_000_000L

    @Before
    fun setUp() {
        suwayomi.start()
        container.prefs.serverUrl = suwayomi.url
        container.prefs.setTokens("access", "refresh", "me")
        aniList.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse = respond(request.body.readUtf8())
        }
        aniList.start()
        repo = newRepository()
    }

    @After
    fun tearDown() {
        container.db.closeOnceOpen()
        suwayomi.stop()
        aniList.shutdown()
    }

    private fun newRepository() = RecommendationRepository(
        api = container.suwayomiApi,
        aniList = AniListApi(OkHttpClient(), aniList.url("/").toString()),
        cacheFile = File(temp.root, "recommendations.json"),
        scope = container.appScope,
        nowMs = { now },
    )

    private fun respond(body: String): MockResponse {
        val name = Regex("""query (\w+)""").find(body)!!.groupValues[1]
        aniListQueries += name
        fun media(id: Int, title: String) = """{"id":$id,"title":{"romaji":"$title"},"synonyms":[],"format":"MANGA"}"""
        fun rec(id: Int, extra: String = """"type":"MANGA","format":"MANGA"""") =
            """{"rating":9,"mediaRecommendation":{"id":$id,$extra}}"""
        val data = when (name) {
            "MatchTitles" -> """{"s0":{"media":[${media(100, "Solo Leveling")}]},"s1":{"media":[${media(5, "Other")}]}}"""
            "RecommendationGraph" -> {
                val novel = rec(203, """"type":"MANGA","format":"NOVEL"""")
                val anime = rec(204, """"type":"ANIME","format":"TV"""")
                """{"page":{"media":[{"id":100,"recommendations":{"nodes":[${rec(201)},${rec(202)},$novel,$anime,null]}}]}}"""
            }
            "MediaById" -> """{"page":{"media":[${media(201, "First")},${media(202, "Second")}]}}"""
            "DiscoverHome" -> """{"trending":{"media":[${media(7, "Hit")}]}}"""
            else -> error("Unexpected query $name")
        }
        return MockResponse().setBody("""{"data":$data}""")
    }

    private fun waitFor(condition: () -> Boolean) {
        val limit = System.currentTimeMillis() + 5_000
        while (!condition()) {
            check(System.currentTimeMillis() < limit) { "Timed out" }
            Thread.sleep(20)
        }
    }

    @Test
    fun `synopses have no gaps of several blank lines`() {
        val html = "First.<br><br>\n\n(Source: X)<br>\n<br>\n<i>Notes:</i><br>\n- One<br>\n- Two"
        assertEquals(
            "First.\n\n(Source: X)\n\nNotes:\n- One\n- Two",
            com.lukwn.lectormanga.ui.common.FormatUtils.stripHtml(html),
        )
    }

    @Test
    fun homeShelvesAreAskedForOnceUntilRefreshed() = runBlocking {
        val api = AniListApi(OkHttpClient(), aniList.url("/").toString())
        assertEquals(listOf(7), api.fetchDiscoverHome("ALL").trending.map { it.id })
        api.fetchDiscoverHome("ALL")
        assertEquals(1, aniListQueries.size)
        api.fetchDiscoverHome("KR")
        api.fetchDiscoverHome("ALL", fresh = true)
        assertEquals(3, aniListQueries.size)
    }

    @Test
    fun recommendationsAreMatchedOnceAndCachedForADay() = runBlocking {
        suwayomi.mangas[1] = "Solo Leveling (Official)"
        suwayomi.mangas[2] = "Homemade comic"

        val first = repo.personal(container.suwayomiApi.libraryMangas())
        assertEquals(listOf("MatchTitles", "RecommendationGraph", "MediaById"), aniListQueries)
        assertEquals(listOf(201, 202), first.ranked.map { it.id })
        assertEquals(listOf("Solo Leveling"), first.ranked.first().reasons)
        waitFor { suwayomi.mangaMetas.size == 2 }
        assertEquals("100", suwayomi.mangaMetas[1]?.get("lector.anilistId"))
        assertTrue(suwayomi.mangaMetas[2]?.get("lector.anilistId").orEmpty().startsWith("none:"))

        aniListQueries.clear()
        assertEquals(first, newRepository().personal(container.suwayomiApi.libraryMangas()))
        assertEquals(emptyList<String>(), aniListQueries)

        // The next day only the recommendations are asked again, not the titles.
        now += 25L * 3_600_000L
        repo.personal(container.suwayomiApi.libraryMangas())
        assertEquals(listOf("RecommendationGraph", "MediaById"), aniListQueries)
    }

    @Test
    fun notInterestedIsSharedThroughTheServerAndUndoneIfItFails() = runBlocking {
        repo.setHidden(201, "First \"quoted\"", hide = true)
        val other = newRepository()
        other.refreshHidden()
        assertEquals(mapOf(201 to "First \"quoted\""), other.hidden.value)

        suwayomi.down = true
        assertTrue(runCatching { other.setHidden(201, "First", hide = false) }.isFailure)
        assertEquals(setOf(201), other.hidden.value.keys)
        assertTrue(runCatching { other.setHidden(202, "Second", hide = true) }.isFailure)
        assertEquals(setOf(201), other.hidden.value.keys)
    }

    private fun addChapter(id: Int, mangaId: Int, fetchedAt: Long, isRead: Boolean = false) {
        suwayomi.chapters[id] =
            FakeSuwayomi.FakeChapter(id, mangaId, "Chapter $id", isRead = isRead, fetchedAtSeconds = fetchedAt)
    }

    private fun check() = runBlocking { container.newChaptersChecker.check() }

    @Test
    fun onlyChaptersFoundSinceTheLastCheckAreNews() {
        suwayomi.mangas[1] = "Read"
        suwayomi.mangas[2] = "Just added"
        suwayomi.inLibraryAt[2] = 150
        addChapter(1, 1, fetchedAt = 100)
        assertEquals("the first check only sets the starting point", emptyList<Any>(), check())

        addChapter(2, 1, fetchedAt = 200)
        addChapter(3, 1, fetchedAt = 210)
        addChapter(4, 1, fetchedAt = 205, isRead = true)
        addChapter(5, 2, fetchedAt = 220)
        val news = check().single()
        assertEquals("Read", news.manga.title)
        assertEquals(listOf("Chapter 3", "Chapter 2"), news.chapterNames)

        assertEquals("announced once", emptyList<Any>(), check())
        addChapter(6, 2, fetchedAt = 300)
        assertEquals("from now on, also of the added one", "Just added", check().single().manga.title)
    }

    private fun runWorker() = runBlocking {
        TestListenableWorkerBuilder<NewChaptersWorker>(app).build().doWork()
    }

    @Test
    fun theWorkerNotifiesEachMangaAndMissesNothingWhileTheServerIsDown() {
        val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        suwayomi.mangas[1] = "One"
        suwayomi.mangas[2] = "Two"
        addChapter(1, 1, fetchedAt = 100)
        runWorker()

        addChapter(2, 1, fetchedAt = 200)
        addChapter(3, 2, fetchedAt = 200)
        suwayomi.down = true
        assertEquals(ListenableWorker.Result.success(), runWorker())
        assertEquals(0, shadowOf(manager).size())

        suwayomi.down = false
        runWorker()
        // One per manga and the group summary.
        assertEquals(3, shadowOf(manager).size())
        container.newChaptersNotifier.dismiss(1)
        assertEquals(2, shadowOf(manager).size())
    }

    @Test
    fun turnedOffItAsksNothing() {
        container.prefs.notifyNewChapters = false
        suwayomi.operations.clear()
        runWorker()
        assertEquals(emptyList<String>(), suwayomi.operations)
    }

    @Test
    fun finishingAChapterUpdatesTheTrackers() {
        suwayomi.mangas[1] = "One"
        addChapter(1, 1, fetchedAt = 100)
        container.progress.save(chapterId = 1, mangaId = 1, page = 2, isRead = false)
        waitFor { suwayomi.chapters.getValue(1).lastPageRead == 2 }
        container.progress.save(chapterId = 1, mangaId = 1, page = 9, isRead = true)
        waitFor { "TrackProgress" in suwayomi.operations }
        assertEquals(1, suwayomi.operations.count { it == "TrackProgress" })
    }

    @Test
    fun historyGroupsChaptersReadInARow() {
        fun chapter(id: Int, mangaId: Int, at: Long) =
            ChapterWithManga(id = id, lastReadAt = at.toString(), manga = ChapterManga(mangaId, "M$mangaId"))
        val day = 86_400L
        val rows = HistoryRows.build(
            listOf(
                chapter(5, 1, 10 * day + 50),
                chapter(4, 1, 10 * day + 40),
                chapter(9, 2, 10 * day + 30),
                chapter(3, 1, 10 * day + 20),
                chapter(2, 1, 9 * day + 10),
            ),
            ZoneOffset.UTC,
        )
        val summary = rows.map { row ->
            when (row) {
                is HistoryRow.Day -> row.date
                is HistoryRow.Reading -> row.chapter.id to row.more
            }
        }
        assertEquals(
            listOf(LocalDate.ofEpochDay(10), 5 to 1, 9 to 0, 3 to 0, LocalDate.ofEpochDay(9), 2 to 0),
            summary,
        )
    }
}
