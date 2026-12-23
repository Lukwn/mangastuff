package com.lukwn.lectormanga

import android.app.AlertDialog
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.DialogInterface
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.RadioButton
import android.widget.TextView
import androidx.fragment.app.Fragment
import androidx.fragment.app.FragmentActivity
import androidx.recyclerview.widget.ConcatAdapter
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.TestListenableWorkerBuilder
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.discover.Recommender
import com.lukwn.lectormanga.data.library.BATCH_META
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.data.notify.MangaNews
import com.lukwn.lectormanga.data.notify.NewChaptersWorker
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.home.HomeAdapter
import com.lukwn.lectormanga.ui.home.HomeFragment
import com.lukwn.lectormanga.ui.home.HomeRow
import com.lukwn.lectormanga.ui.library.LibraryFragment
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import java.io.File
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
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlertDialog
import org.robolectric.shadows.ShadowToast

/** «Juntar capítulos» on the screens and in the notifications. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = LectorMangaApp::class, qualifiers = "w360dp-h2000dp")
class ChapterBatchScreenTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val container get() = app.container
    private val suwayomi = FakeSuwayomi()
    private val aniList = MockWebServer()

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        container.prefs.serverUrl = suwayomi.url
        container.prefs.setTokens("access", "refresh", "me")
        fakeAniList()
    }

    private fun fakeAniList() {
        aniList.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = MockResponse().setBody("""{"data":{}}""")
        }
        aniList.start()
        val api = AniListApi(OkHttpClient(), aniList.url("/").toString())
        val recommendations = RecommendationRepository(
            container.suwayomiApi, api, File(app.cacheDir, "recommendations-test.json"), container.appScope,
        )
        for ((name, value) in listOf("aniListApi" to api, "recommendations" to recommendations)) {
            AppContainer::class.java.getDeclaredField(name).apply { isAccessible = true }.set(container, value)
        }
    }

    @After
    fun tearDown() {
        container.db.closeOnceOpen()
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
        idle()
        assertTrue(done())
    }

    /** A series read at 100 whose [unread] chapters were found at 200. */
    private fun series(id: Int, unread: Int, batch: String? = "5", status: String = "ONGOING") {
        suwayomi.mangas[id] = "Manga $id"
        suwayomi.statuses[id] = status
        suwayomi.unreadCounts[id] = unread
        suwayomi.chapters[id * 100] = FakeSuwayomi.FakeChapter(
            id * 100, id, "Read", isRead = true, lastReadAtSeconds = 100, fetchedAtSeconds = 50,
        )
        suwayomi.chapters[id * 100 + 1] = FakeSuwayomi.FakeChapter(id * 100 + 1, id, "New", fetchedAtSeconds = 200)
        suwayomi.lastRead[id] = id * 100
        suwayomi.firstUnread[id] = id * 100 + 1
        // Already looked up on AniList: the manga page writes no metadata of its own.
        val unknown = Recommender.encodeAniListId(null, System.currentTimeMillis() / 1000)
        suwayomi.mangaMetas[id] =
            mapOf(Recommender.ANILIST_ID_META to unknown) + listOfNotNull(batch?.let { BATCH_META to it })
    }

    private fun <T : Fragment> show(fragment: T) = Robolectric.buildActivity(FragmentActivity::class.java).also {
        it.get().setTheme(R.style.Theme_LectorManga)
        it.setup()
        it.get().supportFragmentManager.beginTransaction().add(android.R.id.content, fragment).commitNow()
    }

    @Test
    fun homeDoesNotGoOnWithAGatheringSeries() {
        series(1, unread = 3, batch = null)
        series(2, unread = 3)
        val fragment = HomeFragment()
        show(fragment)
        fun rows() = (fragment.requireView().findViewById<RecyclerView>(R.id.recycler).adapter as HomeAdapter).currentList
        fun hero() = rows().filterIsInstance<HomeRow.Hero>().singleOrNull()?.card?.key
        waitFor { hero() == "1" }
        assertTrue(rows().none { it is HomeRow.Shelf && it.key == "continue" })

        // Chosen on the manga page, which leaves this screen underneath.
        runBlocking { container.batches.set(1, 5) }
        waitFor { hero() == null && rows().none { it is HomeRow.Hero } }
    }

    @Test
    fun theLibraryBadgeCountsTheBatchOfAGatheringOne() {
        series(1, unread = 3)
        series(2, unread = 6)
        series(3, unread = 3, status = "COMPLETED")
        val fragment = LibraryFragment()
        val activity = show(fragment)
        fun badges() = (fragment.requireView().findViewById<RecyclerView>(R.id.recycler).adapter as ConcatAdapter)
            .adapters.filterIsInstance<MangaCardAdapter>().single().currentList
            .sortedBy { it.key }.map { it.unreadBadge }
        waitFor { badges() == listOf("3/5", "6", "3") }

        activity.pause()
        runBlocking { container.batches.set(1, 0) }
        activity.resume()
        waitFor { badges() == listOf("3", "6", "3") }
    }

    private fun openManga(): MangaDetailActivity = Robolectric
        .buildActivity(MangaDetailActivity::class.java, MangaDetailActivity.createIntent(app, 1, "Manga 1"))
        .setup().visible().get()

    private fun MangaDetailActivity.facts() = findViewById<TextView>(R.id.manga_meta)?.text?.toString().orEmpty()

    private fun views(view: View): Sequence<View> = sequence {
        yield(view)
        if (view is ViewGroup) for (i in 0 until view.childCount) yieldAll(views(view.getChildAt(i)))
    }

    private fun MangaDetailActivity.choose(option: String): AlertDialog {
        waitFor { findViewById<View>(R.id.btn_batch)?.visibility == View.VISIBLE }
        findViewById<View>(R.id.btn_batch).performClick()
        idle()
        val dialog = ShadowAlertDialog.getLatestAlertDialog()
        views(dialog.window!!.decorView).filterIsInstance<RadioButton>().single { it.text == option }.performClick()
        dialog.getButton(DialogInterface.BUTTON_POSITIVE).performClick()
        idle()
        return dialog
    }

    private fun writes() = suwayomi.operations.filter { it == "SetUserUpdateSettings" || it == "SetMangaMetas" }

    private fun meta() = suwayomi.mangaMetas[1]?.get(BATCH_META)

    @Test
    fun choosingASizeLetsTheServerLookForChaptersBeforeWritingTheMeta() {
        series(1, unread = 3, batch = null)
        suwayomi.excludeUnreadChapters = true
        val activity = openManga()
        activity.choose("5")
        waitFor { activity.facts().contains("Juntando: 3 de 5") }
        assertEquals(listOf("SetUserUpdateSettings", "SetMangaMetas"), writes())
        assertEquals("5", meta())

        // None leaves the setting alone.
        suwayomi.operations.clear()
        suwayomi.excludeNotStarted = true
        activity.choose("No juntar")
        waitFor { !activity.facts().contains("Juntando") }
        assertEquals(listOf("SetMangaMetas"), writes())
        assertEquals("", meta())
    }

    @Test
    fun aSettingAlreadyOffIsNotWritten() {
        series(1, unread = 7, batch = null)
        val activity = openManga()
        activity.choose("5")
        waitFor { activity.facts().contains("De 5 en 5") }
        assertEquals(listOf("SetMangaMetas"), writes())
    }

    @Test
    fun nothingIsWrittenIfTheSettingFails() {
        series(1, unread = 3, batch = null)
        suwayomi.excludeNotStarted = true
        suwayomi.failUserSettings = true
        openManga().choose("5")
        waitFor { ShadowToast.getTextOfLatestToast()?.contains("No se pudo guardar") == true }
        assertEquals(listOf("SetUserUpdateSettings"), writes())
        assertEquals(null, meta())
    }

    @Test
    fun anEndedSeriesIsNotOfferedToGather() {
        series(1, unread = 3, batch = null, status = "COMPLETED")
        val activity = openManga()
        waitFor { activity.findViewById<View>(R.id.btn_change_cover)?.visibility == View.VISIBLE }
        assertEquals(View.GONE, activity.findViewById<View>(R.id.btn_batch).visibility)
    }

    private var found = 1000L

    /** The server finds [count] more chapters of the manga 1. */
    private fun arrive(count: Int): List<MangaNews> {
        repeat(count) {
            found++
            val id = found.toInt()
            suwayomi.chapters[id] = FakeSuwayomi.FakeChapter(id, 1, "Chapter $id", fetchedAtSeconds = found)
        }
        suwayomi.unreadCounts[1] = (suwayomi.unreadCounts[1] ?: 0) + count
        return runBlocking { container.newChaptersChecker.check() }
    }

    private fun startingPoint(batch: String?, unread: Int = 0, status: String = "ONGOING") {
        series(1, unread, batch, status)
        container.prefs.newChaptersSince = found
    }

    @Test
    fun onlyTheCheckThatCompletesTheBatchIsNews() {
        startingPoint("5")
        assertEquals(emptyList<MangaNews>(), arrive(3))
        assertEquals("the starting point advances all the same", found, container.prefs.newChaptersSince)
        assertEquals(listOf(5), arrive(2).map { it.gathered })
        assertEquals(emptyList<MangaNews>(), arrive(1))
    }

    @Test
    fun halfwayThroughAGatheredBatchNothingIsSaidEither() {
        startingPoint("5", unread = 2)
        // Read after the chapters left arrived: not «gathering», but not complete.
        suwayomi.chapters.getValue(100).lastReadAtSeconds = 500
        assertEquals(emptyList<MangaNews>(), arrive(1))
    }

    @Test
    fun withoutASizeOrWithAnEndedSeriesItIsNewsAsAlways() {
        startingPoint("5", status = "COMPLETED")
        assertEquals(listOf(0), arrive(1).map { it.gathered })
        suwayomi.statuses[1] = "ONGOING"
        suwayomi.mangaMetas.remove(1)
        assertEquals(listOf(1), arrive(1).map { it.chapterNames.size })
    }

    @Test
    fun theNotificationSaysHowManyAreReady() {
        startingPoint("5")
        repeat(5) { suwayomi.chapters[2000 + it] = FakeSuwayomi.FakeChapter(2000 + it, 1, "C", fetchedAtSeconds = found + 1) }
        suwayomi.unreadCounts[1] = 5
        runBlocking { TestListenableWorkerBuilder<NewChaptersWorker>(app).build().doWork() }
        val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val texts = shadowOf(manager).allNotifications.map { it.extras.getCharSequence(Notification.EXTRA_TEXT).toString() }
        assertTrue(texts.toString(), "5 capítulos listos para leer" in texts)
    }
}
