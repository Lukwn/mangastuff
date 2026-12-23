package com.lukwn.lectormanga

import android.app.Activity
import android.view.View
import androidx.fragment.app.FragmentActivity
import androidx.recyclerview.widget.ConcatAdapter
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import coil.Coil
import coil.ImageLoader
import coil.intercept.Interceptor
import com.lukwn.lectormanga.data.clips.ClipsException
import com.lukwn.lectormanga.data.clips.ClipsHttp
import com.lukwn.lectormanga.data.covers.CoverRepository
import com.lukwn.lectormanga.data.covers.CoversApi
import com.lukwn.lectormanga.data.covers.OWN_COVER_META
import com.lukwn.lectormanga.data.covers.coverOf
import com.lukwn.lectormanga.data.covers.ownCoverId
import com.lukwn.lectormanga.data.db.LocalChapterEntity
import com.lukwn.lectormanga.data.db.LocalMangaEntity
import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.discover.Recommender
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.data.network.MetaEntry
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.history.HistoryActivity
import com.lukwn.lectormanga.ui.library.LibraryFragment
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = LectorMangaApp::class)
class OwnCoverTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val container get() = app.container
    private val dao get() = container.db.localLibraryDao()
    private val suwayomi = FakeSuwayomi()
    private val aniList = MockWebServer()
    private val aniListQueries = CopyOnWriteArrayList<String>()
    private var now = 1_000_000_000L

    private val own = "11111111-1111-4111-8111-111111111111"
    private val other = "22222222-2222-4222-8222-222222222222"

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        aniList.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                aniListQueries += request.body.readUtf8()
                return MockResponse().setBody(
                    """{"data":{"page":{"media":[{"id":30,"title":{"english":"Vagabond","romaji":"Bagabondo"}}]}}}""",
                )
            }
        }
        aniList.start()
        container.prefs.serverUrl = suwayomi.url
        container.prefs.setTokens("access", "refresh", "me")
        suwayomi.mangas[1] = "Vagabond"
        suwayomi.thumbnails[1] = "/thumb/1"
        suwayomi.covers[own] = "own".toByteArray()
        suwayomi.covers[other] = "other".toByteArray()
    }

    @After
    fun tearDown() {
        container.db.closeOnceOpen()
        suwayomi.stop()
        aniList.shutdown()
    }

    private fun useOwnCover(id: String = own) {
        suwayomi.mangaMetas[1] = mapOf(OWN_COVER_META to id)
    }

    private fun ownUrl(id: String = own) = "${suwayomi.url}/api/clips/covers/$id"

    private fun download(cover: String? = null) = runBlocking {
        dao.upsertManga(LocalMangaEntity(id = 1, title = "Vagabond", thumbnailUrl = "/thumb/1", coverLocalPath = cover))
        dao.upsertChapter(
            LocalChapterEntity(
                id = 7, mangaId = 1, name = "Uno", cbzUri = "content://none/7", cbzFileName = "7.cbz", cbzSizeBytes = 1,
            ),
        )
    }

    private fun saved() = runBlocking { dao.getManga(1)?.coverLocalPath }?.let(::File)

    private fun waitFor(activity: Activity? = null, done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 10_000
        while (!done() && System.currentTimeMillis() < deadline) {
            activity?.let { shadowOf(it.mainLooper).idle() }
            Thread.sleep(10)
        }
        assertTrue(done())
    }

    @Test
    fun `only a uuid in the meta replaces the cover of the source`() {
        assertEquals("/api/clips/covers/$own", coverOf("/thumb/1", listOf(MetaEntry(OWN_COVER_META, own))))
        assertEquals("/thumb/1", coverOf("/thumb/1", listOf(MetaEntry(OWN_COVER_META, ""))))
        assertEquals("", ownCoverId(listOf(MetaEntry(OWN_COVER_META, "../$own"))))
        assertNull(coverOf(null, emptyList()))
    }

    @Test
    fun `the saved cover is replaced by the one in use`() = runBlocking {
        val store = container.covers
        val source = File(store.ensure(1, null, "/thumb/1", "")!!)
        assertEquals("1.jpg", source.name)

        val mine = File(store.ensure(1, source.path, "/thumb/1", own)!!)
        assertEquals("1-$own.jpg", mine.name)
        assertEquals("own", mine.readText())
        assertFalse(source.exists())

        val back = File(store.ensure(1, mine.path, "/thumb/1", "")!!)
        assertEquals("/thumb/1", back.readText())
        assertFalse(mine.exists())
    }

    @Test
    fun `a failed download keeps the old cover, and one in order asks for nothing`() = runBlocking {
        val store = container.covers
        val source = store.ensure(1, null, "/thumb/1", "")!!
        suwayomi.coverStatus = 500
        assertEquals(source, store.ensure(1, source, "/thumb/1", own))
        assertEquals(listOf("1.jpg"), File(source).parentFile!!.list()!!.toList())

        suwayomi.down = true
        assertEquals(source, store.ensure(1, source, "/thumb/1", ""))
        // Unknown, as in an import without server.
        assertEquals(source, store.ensure(1, source, "/thumb/1", null))
    }

    @Test
    fun `syncing updates the database, only for downloaded mangas`() = runBlocking {
        container.covers.sync(1, "/thumb/1", own)
        assertNull(dao.getManga(1))
        assertTrue(suwayomi.clipRequests.isEmpty())

        download()
        container.covers.sync(1, null, own)
        assertEquals("1-$own.jpg", saved()!!.name)
        container.covers.sync(1, null, own)
        assertEquals(1, suwayomi.clipRequests.size)
    }

    @Test
    fun `own covers go away with the account`() = runBlocking {
        download()
        container.covers.sync(1, null, own)
        val mine = saved()!!

        container.forgetPreviousAccount("sister")
        assertFalse(mine.exists())
        assertNull(saved())
        assertEquals("/thumb/1", dao.getManga(1)!!.thumbnailUrl)
    }

    private fun repository() = CoverRepository(
        container.suwayomiApi,
        CoversApi(ClipsHttp(container.prefs, container.httpClient)),
        RecommendationRepository(
            container.suwayomiApi,
            AniListApi(OkHttpClient(), aniList.url("/").toString()),
            File(app.cacheDir, "recommendations.json"),
            container.appScope,
        ),
        AniListApi(OkHttpClient(), aniList.url("/").toString()),
        container.covers,
        container.appScope,
    ) { now }

    private fun meta() = suwayomi.mangaMetas[1]?.get(OWN_COVER_META)

    /** Longer than one piece of base64. */
    private val image = ByteArray(100_000) { it.toByte() }

    @Test
    fun `a new cover is uploaded and then pointed at, and can be undone`() = runBlocking {
        download()
        suwayomi.mangaMetas[1] = mapOf("lector.anilistId" to "30")
        val repository = repository()

        assertEquals("", repository.set(1, "", image))
        val id = suwayomi.covers.keys.single { it != own && it != other }
        assertArrayEquals(image, suwayomi.covers[id])
        assertEquals(id, meta())
        assertEquals("30", suwayomi.mangaMetas[1]!!["lector.anilistId"])
        assertEquals(1, repository.changes.value)
        waitFor { saved()?.name == "1-$id.jpg" }

        repository.set(1, id, null)
        assertEquals("", meta())
        waitFor { saved()?.name == "1.jpg" }

        repository.write(1, id)
        assertEquals(id, meta())
        assertEquals(3, repository.changes.value)
    }

    @Test
    fun `trying again sends the same id`() = runBlocking {
        val repository = repository()
        suwayomi.coverStatus = 507
        val error = runCatching { repository.set(1, "", image) }.exceptionOrNull()
        assertEquals("No caben más portadas.", (error as ClipsException).message)
        assertNull(meta())

        // Uploaded, but the meta could not be written.
        suwayomi.coverStatus = null
        suwayomi.failMetas = true
        assertTrue(runCatching { repository.set(1, "", image) }.isFailure)
        suwayomi.failMetas = false
        repository.set(1, "", image)
        val id = suwayomi.covers.keys.single { it != own && it != other }
        assertEquals(id, meta())
        assertEquals(2, suwayomi.clipRequests.count { it == "POST /covers" } - 1)

        // A finished upload is not remembered: the same picture chosen later is another cover.
        repository.set(1, id, image)
        assertEquals(4, suwayomi.covers.size)
    }

    private val volumes = """[{"volume":"1","covers":[{"locale":"ja","imageUrl":"/api/clips/volumes/u/f"}],"chapters":[1,8.5]},
        {"volume":"2","covers":[],"chapters":null}]"""

    @Test
    fun `volumes are asked for with the titles of AniList and kept for a day`() = runBlocking {
        val repository = repository()
        val meta = listOf(MetaEntry(Recommender.ANILIST_ID_META, "30"))
        suwayomi.volumes = volumes
        suwayomi.volumesStatus = 502
        val error = runCatching { repository.volumes(1, "Vagabond", meta) }.exceptionOrNull()
        assertEquals("MangaDex no responde.", (error as ClipsException).message)

        suwayomi.volumesStatus = null
        val found = repository.volumes(1, "Vagabond", meta)
        assertEquals(listOf(1.0, 8.5), found.first().chapters)
        assertNull(found.last().chapters)
        // The title of the source is one of them already.
        assertEquals("GET /volumes?anilist=30&title=Vagabond&title=Bagabondo", suwayomi.clipRequests.last())

        repository.volumes(1, "Vagabond", meta)
        assertEquals(2, suwayomi.clipRequests.size)
        now += 25L * 60 * 60 * 1000
        repository.volumes(1, "Vagabond", meta)
        assertEquals(3, suwayomi.clipRequests.size)

        val notThere = listOf(MetaEntry(Recommender.ANILIST_ID_META, Recommender.encodeAniListId(null, System.currentTimeMillis() / 1000)))
        assertTrue(repository.volumes(1, "Vagabond", notThere).isEmpty())
        assertEquals(3, suwayomi.clipRequests.size)
    }

    /** What is asked of Coil, without needing it to load anything. */
    private fun watchImages(): List<Any> {
        val asked = CopyOnWriteArrayList<Any>()
        Coil.setImageLoader(
            ImageLoader.Builder(app)
                .components {
                    add(
                        Interceptor { chain ->
                            asked += chain.request.data
                            chain.proceed(chain.request)
                        },
                    )
                }
                .build(),
        )
        return asked
    }

    @Test
    @Config(sdk = [26, 34])
    fun `the library shows the own cover, also while the saved file is another`() {
        useOwnCover()
        download(cover = runBlocking { container.covers.ensure(1, null, "/thumb/1", "") })
        suwayomi.coverStatus = 500
        val activity = Robolectric.buildActivity(FragmentActivity::class.java)
            .also { it.get().setTheme(R.style.Theme_LectorManga) }
            .setup().get()
        val fragment = LibraryFragment()
        activity.supportFragmentManager.beginTransaction().add(android.R.id.content, fragment).commitNow()

        fun cards(view: View) = (view.findViewById<RecyclerView>(R.id.recycler).adapter as ConcatAdapter)
            .adapters.filterIsInstance<MangaCardAdapter>().single().currentList
        waitFor(activity) { cards(fragment.requireView()).isNotEmpty() }
        val card = cards(fragment.requireView()).single()
        assertEquals(ownUrl(), card.coverUrl)
        assertNull(card.coverFilePath)
    }

    @Test
    fun `the ficha shows the own cover`() {
        useOwnCover()
        val asked = watchImages()
        val activity = Robolectric
            .buildActivity(MangaDetailActivity::class.java, MangaDetailActivity.createIntent(app, 1, "Vagabond"))
            .setup().visible().get()
        waitFor(activity) { ownUrl() in asked }
    }

    @Test
    fun `the history shows the own cover`() {
        useOwnCover()
        suwayomi.chapters[7] = FakeSuwayomi.FakeChapter(
            7, 1, "Uno", isRead = true, lastReadAtSeconds = System.currentTimeMillis() / 1000,
        )
        val asked = watchImages()
        val activity = Robolectric.buildActivity(HistoryActivity::class.java).setup().visible().get()
        waitFor(activity) { ownUrl() in asked }
    }
}
