package com.lukwn.lectormanga

import android.content.Intent
import android.os.Looper
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.ScrollView
import android.widget.TextView
import androidx.fragment.app.FragmentActivity
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.library.ISSUE_META
import com.lukwn.lectormanga.data.library.IssueRecord
import com.lukwn.lectormanga.data.library.parseIssueRecord
import com.lukwn.lectormanga.data.network.AniListApi
import com.lukwn.lectormanga.data.prefs.MangaReaderOverride
import com.lukwn.lectormanga.data.prefs.ReaderMode
import com.lukwn.lectormanga.ui.home.HomeAdapter
import com.lukwn.lectormanga.ui.home.HomeFragment
import com.lukwn.lectormanga.ui.home.HomeRow
import com.lukwn.lectormanga.ui.issue.IssueActivity
import com.lukwn.lectormanga.ui.issue.IssueEdgeView
import com.lukwn.lectormanga.ui.reader.PagedReaderView
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import java.time.Duration
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [26, 34], application = LectorMangaApp::class, qualifiers = "w360dp-h640dp")
class IssueScreenTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()
    private val aniList = MockWebServer()

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
        aniList.enqueue(MockResponse().setBody("{\"data\":{}}"))
        aniList.start()
        AppContainer::class.java.getDeclaredField("aniListApi").apply { isAccessible = true }
            .set(app.container, AniListApi(OkHttpClient(), aniList.url("/").toString()))
        series(1, "Vagabond", reached = 100.0)
        series(2, "Monster", reached = 5.0)
    }

    @After
    fun tearDown() {
        app.container.db.closeOnceOpen()
        suwayomi.stop()
        aniList.shutdown()
    }

    /** Up to date until a chapter arrived: `id0` read, `id1` new. */
    private fun series(id: Int, title: String, reached: Double) {
        val now = System.currentTimeMillis()
        suwayomi.mangas[id] = title
        suwayomi.unreadCounts[id] = 1
        suwayomi.chapters[id * 10] = FakeSuwayomi.FakeChapter(
            id * 10, id, "Cap. ${reached.toInt()}", isRead = true, lastReadAtSeconds = 100, number = reached,
        )
        suwayomi.chapters[id * 10 + 1] = FakeSuwayomi.FakeChapter(
            id * 10 + 1, id, "Cap. ${reached.toInt() + 1}", fetchedAtSeconds = now / 1000, number = reached + 1,
        )
        suwayomi.latestRead[id] = id * 10
        suwayomi.lastRead[id] = id * 10
        suwayomi.firstUnread[id] = id * 10 + 1
        suwayomi.latestUploaded[id] = now
    }

    private fun written() {
        val record = IssueRecord(
            number = 3,
            openedAt = System.currentTimeMillis() / 1000,
            series = listOf(IssueRecord.Entry(1, listOf(11)), IssueRecord.Entry(2, listOf(21))),
            leads = listOf(1),
        )
        suwayomi.globalMetas[ISSUE_META] = record.toJson()
    }

    private fun idle() = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50))

    private fun waitFor(what: String, done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 15_000
        while (!done()) {
            if (System.currentTimeMillis() > deadline) throw AssertionError("Waited too long for $what")
            idle()
            Thread.sleep(10)
        }
        idle()
    }

    private fun View.all(): List<View> =
        listOf(this) + ((this as? ViewGroup)?.let { group -> (0 until group.childCount).flatMap { group.getChildAt(it).all() } }.orEmpty())

    private fun home(): HomeFragment {
        val fragment = HomeFragment()
        Robolectric.buildActivity(FragmentActivity::class.java).also {
            it.get().setTheme(R.style.Theme_LectorManga)
            it.setup()
            it.get().supportFragmentManager.beginTransaction().add(android.R.id.content, fragment).commitNow()
        }
        return fragment
    }

    private fun HomeFragment.news(): HomeRow.NewsHeader? =
        (requireView().findViewById<RecyclerView>(R.id.recycler).adapter as HomeAdapter)
            .currentList.filterIsInstance<HomeRow.NewsHeader>().singleOrNull()

    @Test
    fun `home says an issue is out and opens it without writing anything`() {
        val home = home()
        waitFor("the issue") { home.news()?.issue != null }
        val issue = home.news()!!.issue!!
        assertEquals("Ha salido el número 1: 2 series para leer de una sentada.", issue.text)
        assertEquals("Leer el número", issue.button)
        assertEquals("Vagabond", issue.front.title)
        assertEquals(listOf("Monster" to "6"), issue.front.rest)

        val list = home.requireView().findViewById<RecyclerView>(R.id.recycler)
        list.scrollToPosition((list.adapter as HomeAdapter).currentList.indexOf(home.news()))
        waitFor("the button") { list.findViewById<Button>(R.id.btn_issue) != null }
        list.findViewById<Button>(R.id.btn_issue).performClick()
        assertEquals(IssueActivity::class.java.name, shadowOf(home.requireActivity()).nextStartedActivity.component!!.className)
        assertTrue("SetGlobalMeta" !in suwayomi.operations)
    }

    @Test
    fun `home says where the reading of the issue is`() {
        written()
        suwayomi.chapters.getValue(11).isRead = true
        val home = home()
        waitFor("the issue") { home.news()?.issue != null }
        assertEquals("Vas por el número 3. Te queda una serie.", home.news()!!.issue!!.text)
        assertEquals("Seguir con el número", home.news()!!.issue!!.button)
    }

    @Test
    fun `without two series home is as always`() {
        suwayomi.unreadCounts[2] = 0
        val home = home()
        waitFor("the news") { home.news() != null && "UnreadChapters" in suwayomi.operations }
        repeat(20) {
            idle()
            Thread.sleep(10)
        }
        assertNull(home.news()!!.issue)
    }

    private fun open(): ActivityController<IssueActivity> = Robolectric
        .buildActivity(IssueActivity::class.java, IssueActivity.createIntent(app))
        .setup().visible()

    private fun IssueActivity.shown(id: Int) = findViewById<View>(id).let { view ->
        generateSequence(view) { it.parent as? View }.all { it.visibility == View.VISIBLE }
    }

    private fun IssueActivity.text(id: Int) = findViewById<TextView>(id).text.toString()

    private fun IssueActivity.rows() = findViewById<ViewGroup>(R.id.rows).let { rows ->
        (0 until rows.childCount).map { rows.getChildAt(it) }
    }

    private fun View.textOf(id: Int) = findViewById<TextView>(id).text.toString()

    @Test
    fun `opening the issue writes it down once, and a rotation keeps the step`() {
        val controller = open()
        fun page() = controller.get()
        waitFor("the contents") { page().rows().size == 2 && ISSUE_META in suwayomi.globalMetas }
        val record = parseIssueRecord(suwayomi.globalMetas[ISSUE_META])!!
        assertEquals(1, record.number)
        assertEquals(listOf(listOf(11), listOf(21)), record.series.map { it.chapters })
        assertEquals("101", page().rows()[0].textOf(R.id.number))
        assertEquals("Empezar", page().text(R.id.btn_start))
        // The pages are asked for, one chapter at a time.
        waitFor("the pages") { page().rows()[1].textOf(R.id.detail) == "4 páginas" }

        page().findViewById<View>(R.id.btn_start).performClick()
        assertTrue(page().shown(R.id.title_page))
        assertEquals("101", page().text(R.id.number))
        assertEquals("4 páginas", page().text(R.id.detail))
        assertEquals(2, page().findViewById<IssueEdgeView>(R.id.edge).parts.size)

        controller.recreate()
        waitFor("the title page again") { page().shown(R.id.title_page) && page().text(R.id.number) == "101" }
        assertEquals(1, suwayomi.operations.count { it == "SetGlobalMeta" })

        page().onBackPressedDispatcher.onBackPressed()
        assertTrue(page().shown(R.id.contents))
        assertTrue(!page().isFinishing)
        page().onBackPressedDispatcher.onBackPressed()
        assertTrue(page().isFinishing)
    }

    private fun settle() = repeat(20) {
        idle()
        Thread.sleep(10)
    }

    private fun asked(operation: String) = suwayomi.operations.count { it == operation }

    @Test
    fun `opening the issue has the server look in series with something unread, once`() {
        suwayomi.excludeUnreadChapters = true
        suwayomi.excludeNotStarted = true
        val controller = open()
        waitFor("the setting") { controller.get().rows().size == 2 && !suwayomi.excludeUnreadChapters }
        settle()
        controller.recreate()
        waitFor("the contents again") { controller.get().rows().size == 2 }
        controller.pause().stop().destroy()
        val again = open()
        waitFor("the contents once more") { again.get().rows().size == 2 }
        settle()
        assertTrue(suwayomi.excludeNotStarted)
        assertEquals(1, asked("UserUpdateSettings"))
        assertEquals(1, asked("SearchSeriesWithUnread"))
    }

    @Test
    fun `an issue already opened leaves the setting that is off`() {
        written()
        val controller = open()
        waitFor("the setting") { controller.get().rows().size == 2 && asked("UserUpdateSettings") > 0 }
        settle()
        assertEquals(0, asked("SearchSeriesWithUnread"))
    }

    @Test
    fun `the issue shows if the setting cannot be changed, and it is tried again later`() {
        suwayomi.excludeUnreadChapters = true
        suwayomi.failUserSettings = true
        val controller = open()
        waitFor("the contents") { controller.get().rows().size == 2 && asked("SearchSeriesWithUnread") > 0 }
        settle()
        assertTrue(suwayomi.excludeUnreadChapters)
        suwayomi.failUserSettings = false
        controller.pause().stop().destroy()
        open()
        waitFor("the setting") { !suwayomi.excludeUnreadChapters }
    }

    @Test
    fun `every page survives turning the device both ways`() {
        written()
        for (step in listOf(IssueActivity.CONTENTS, 1, IssueActivity.CLOSING)) {
            RuntimeEnvironment.setQualifiers("w360dp-h640dp-port")
            val controller = Robolectric
                .buildActivity(IssueActivity::class.java, IssueActivity.createIntent(app, step))
                .setup().visible()
            val page = when (step) {
                IssueActivity.CONTENTS -> R.id.contents
                IssueActivity.CLOSING -> R.id.closing
                else -> R.id.title_page
            }
            waitFor("step $step") { controller.get().shown(page) }
            for ((qualifiers, upright) in listOf("w640dp-h360dp-land" to false, "w360dp-h640dp-port" to true)) {
                RuntimeEnvironment.setQualifiers(qualifiers)
                controller.recreate()
                waitFor("step $step, $qualifiers") { controller.get().shown(page) }
                assertEquals(upright, controller.get().findViewById<View>(R.id.contents) is ScrollView)
            }
            controller.pause().stop().destroy()
        }
    }

    @Test
    fun `a title page opens the reader inside the issue and leaves the contents behind`() {
        written()
        val controller = open()
        val activity = controller.get()
        waitFor("the contents") { activity.rows().size == 2 }
        activity.rows()[1].performClick()
        activity.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_SPACE))
        val started = shadowOf(activity).nextStartedActivity
        assertEquals(ReaderActivity::class.java.name, started.component!!.className)
        assertEquals(21, started.getIntExtra("chapter_id", 0))
        assertTrue(started.getBooleanExtra("issue", false))
        controller.pause().stop()
        assertEquals(IssueActivity.CONTENTS, activity.step)
    }

    @Test
    fun `the last page sums up, and says what was skipped`() {
        written()
        suwayomi.chapters.getValue(11).isRead = true
        val controller = open()
        val activity = controller.get()
        waitFor("the contents") { activity.rows().size == 2 }
        assertEquals("Leído", activity.rows()[0].textOf(R.id.detail))
        assertEquals("Seguir", activity.text(R.id.btn_start))

        controller.newIntent(IssueActivity.createIntent(app, IssueActivity.CLOSING))
        assertTrue(activity.shown(R.id.closing))
        waitFor("the pages") { activity.text(R.id.summary).startsWith("2 capítulos y 8 páginas. El próximo número sale el domingo ") }
        assertEquals("Te falta una serie", activity.text(R.id.btn_skipped))
        activity.findViewById<View>(R.id.btn_close).performClick()
        assertTrue(activity.isFinishing)
    }

    @Test
    fun `there is nothing to show without an issue`() {
        suwayomi.unreadCounts[2] = 0
        val activity = open().get()
        waitFor("the answer") { activity.shown(R.id.status) }
        assertEquals("Todavía no hay número", activity.text(R.id.status_title))
    }

    private fun reader(mode: ReaderMode, chapterId: Int, mangaId: Int = 1): ActivityController<ReaderActivity> {
        val settings = app.container.prefs.readerSettings
        app.container.prefs.readerSettings =
            settings.copy(mangaOverrides = mapOf(mangaId to MangaReaderOverride(mode = mode)))
        val intent = ReaderActivity.createIntent(app, mangaId, "Vagabond", chapterId, issue = true)
        val controller = Robolectric.buildActivity(ReaderActivity::class.java, intent).setup().visible()
        waitFor("the reader") { controller.get().view() != null }
        return controller
    }

    private fun ReaderActivity.view(): View? = findViewById<ViewGroup>(R.id.reader_container).getChildAt(0)

    /** Waits until the reader has its place in the issue: only then is there an edge to show. */
    private fun ReaderActivity.known() {
        val view = view() as PagedReaderView
        view.onToggleHud!!.invoke()
        waitFor("the issue") { findViewById<View>(R.id.issue_edge).visibility == View.VISIBLE }
        view.onToggleHud!!.invoke()
        idle()
    }

    /** Turns pages until something else is opened. */
    private fun ReaderActivity.turnToTheEnd(): Intent {
        var started: Intent? = null
        waitFor("leaving the reader") {
            (view() as? PagedReaderView)?.step(1)
            idle()
            started = shadowOf(this).nextStartedActivity
            started != null
        }
        return started!!
    }

    @Test
    fun `past the last chapter of a series comes the title page of the next one`() {
        written()
        // The manga has another chapter of its own, which is not in the issue.
        suwayomi.chapters[12] = FakeSuwayomi.FakeChapter(12, 1, "Cap. 102", number = 102.0)
        val activity = reader(ReaderMode.SINGLE_PAGE, 11).get()
        activity.known()
        val started = activity.turnToTheEnd()
        assertEquals(IssueActivity::class.java.name, started.component!!.className)
        assertEquals(2, started.getIntExtra("step", -5))
        val flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        assertEquals(flags, started.flags and flags)
        assertTrue(activity.isFinishing)
        waitFor("the progress") { suwayomi.chapters.getValue(11).isRead }
    }

    private fun ReaderActivity.panel(): List<View> {
        val list = (view() as ViewGroup).getChildAt(0) as RecyclerView
        list.scrollToPosition(list.adapter!!.itemCount - 1)
        idle()
        return list.all()
    }

    private fun ReaderActivity.panelText(id: Int) =
        panel().firstOrNull { it.id == id }?.let { (it as TextView).text.toString() }

    @Test
    fun `the cascade offers the next series, and the end of the issue after the last`() {
        written()
        val first = reader(ReaderMode.CASCADE, 11).get()
        waitFor("the next series") { first.panelText(R.id.btn_next_chapter) == "Seguir" }
        assertEquals("6", first.panelText(R.id.next_mark))
        assertEquals("Monster", first.panelText(R.id.next_title))
        assertEquals("Volver al número", first.panelText(R.id.btn_back_to_manga))

        val last = reader(ReaderMode.CASCADE, 21, mangaId = 2).get()
        waitFor("the end") { last.panelText(R.id.btn_next_chapter) == "Cerrar la revista" }
        assertEquals("Fin", last.panelText(R.id.next_mark))
        assertEquals("Esta era la última serie del número 3.", last.panelText(R.id.next_title))
        last.panel().first { it.id == R.id.btn_next_chapter }.performClick()
        assertEquals(IssueActivity.CLOSING, shadowOf(last).nextStartedActivity.getIntExtra("step", -5))
    }

    @Test
    fun `the way back goes to the issue, and the edge shows with the controls`() {
        written()
        val activity = reader(ReaderMode.SINGLE_PAGE, 11).get()
        val edge = activity.findViewById<View>(R.id.issue_edge)
        assertEquals(View.GONE, edge.visibility)
        activity.known()
        assertEquals(View.GONE, edge.visibility)
        assertEquals("Volver al número", activity.findViewById<View>(R.id.btn_back).contentDescription)
        activity.findViewById<View>(R.id.btn_back).performClick()
        assertTrue(activity.isFinishing)
        assertNull(shadowOf(activity).nextStartedActivity)
    }

    @Test
    fun `a chapter that is not in the issue is read as always`() {
        written()
        suwayomi.chapters[12] = FakeSuwayomi.FakeChapter(12, 1, "Cap. 102", number = 102.0)
        val activity = reader(ReaderMode.CASCADE, 12).get()
        waitFor("the usual panel") { activity.panelText(R.id.next_mark) == "No hay más" }
        assertEquals("Volver a la ficha", activity.panelText(R.id.btn_back_to_manga))
    }
}
