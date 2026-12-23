package com.lukwn.lectormanga

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.ContextThemeWrapper
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.RadioButton
import android.widget.Switch
import android.widget.FrameLayout
import android.widget.TextView
import androidx.fragment.app.Fragment
import androidx.fragment.app.FragmentActivity
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import com.lukwn.lectormanga.ui.auth.LoginActivity
import com.lukwn.lectormanga.ui.browse.BrowseFragment
import com.lukwn.lectormanga.ui.browse.GlobalSearchActivity
import com.lukwn.lectormanga.ui.browse.MatchSourcesSheet
import com.lukwn.lectormanga.ui.browse.SourceCatalogActivity
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.history.HistoryActivity
import com.lukwn.lectormanga.ui.widget.FlowGroup
import com.lukwn.lectormanga.ui.widget.MonthView
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.home.HomeAdapter
import com.lukwn.lectormanga.ui.home.HomeRow
import com.lukwn.lectormanga.ui.downloads.DownloadsFragment
import com.lukwn.lectormanga.ui.library.LibraryFragment
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import com.lukwn.lectormanga.ui.reader.ChapterEnd
import com.lukwn.lectormanga.ui.reader.ChapterEndHolder
import com.lukwn.lectormanga.ui.reader.ChapterNavEntry
import com.lukwn.lectormanga.ui.reader.ReaderPageSource
import com.lukwn.lectormanga.ui.reader.ReaderSettingsSheet
import com.lukwn.lectormanga.ui.settings.SettingsFragment
import com.lukwn.lectormanga.ui.widget.InkTitle
import java.time.DayOfWeek
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.temporal.TemporalAdjusters
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Opens the screens: a layout that cannot be created only fails at run time. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = LectorMangaApp::class)
class ScreensTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()

    @Before
    fun setUp() {
        suwayomi.start()
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
    }

    @After
    fun tearDown() {
        app.container.db.closeOnceOpen()
        suwayomi.stop()
    }

    private fun open(fragment: Fragment): View {
        val activity = Robolectric.buildActivity(FragmentActivity::class.java)
            .also { it.get().setTheme(R.style.Theme_LectorManga) }
            .setup().get()
        activity.supportFragmentManager.beginTransaction().add(android.R.id.content, fragment).commitNow()
        shadowOf(activity.mainLooper).idle()
        return fragment.requireView()
    }

    /** Android 8 too: it rejects some drawables that work in the rest. */
    @Test
    @Config(sdk = [26, 34])
    fun everyTabOpens() {
        listOf(LibraryFragment(), BrowseFragment(), DownloadsFragment(), SettingsFragment()).forEach { fragment ->
            assertNotNull(open(fragment))
        }
    }

    @Test
    @Config(sdk = [26, 34])
    fun loginAndAMangaOpenWithoutAServer() {
        suwayomi.down = true
        Robolectric.buildActivity(LoginActivity::class.java).setup()
        val activity = Robolectric
            .buildActivity(MangaDetailActivity::class.java, MangaDetailActivity.createIntent(app, 1, "Vagabond"))
            .setup().get()
        shadowOf(activity.mainLooper).idle()
        assertEquals("Vagabond", activity.findViewById<InkTitle>(R.id.manga_title).text)
    }

    @Test
    @Config(sdk = [26, 34])
    fun theLastPageOffersTheNextChapter() {
        val parent = FrameLayout(ContextThemeWrapper(app, R.style.Theme_LectorManga_Reader))
        val holder = ChapterEndHolder(parent)
        fun text(id: Int) = holder.itemView.findViewById<TextView>(id).text.toString()
        val read = ChapterNavEntry(1, "Capítulo 7", 7.0, 1, 0, true)
        val next = ChapterNavEntry(2, "Ch. 8: El duelo", 8.0, 2, 0, false)
        var opened = 0

        holder.bind(ChapterEnd(read, next, left = 3), onNext = { opened++ }, onBack = {})
        assertEquals(
            listOf("7", "8", "El duelo", "Te quedan 3."),
            listOf(R.id.read_mark, R.id.next_mark, R.id.next_title, R.id.next_left).map(::text),
        )
        holder.itemView.findViewById<View>(R.id.next_block).performClick()
        assertEquals(1, opened)

        holder.bind(ChapterEnd(next, null, left = 0), onNext = { opened++ }, onBack = {})
        assertEquals("No hay más", text(R.id.next_mark))
        assertEquals(View.GONE, holder.itemView.findViewById<View>(R.id.btn_next_chapter).visibility)
        holder.itemView.findViewById<View>(R.id.next_block).performClick()
        assertEquals(1, opened)
    }

    @Test
    @Config(sdk = [26, 34])
    fun settingsStartWithDownloadsOnlyOverWifi() {
        val settings = open(SettingsFragment())
        assertTrue(settings.findViewById<Switch>(R.id.switch_wifi_only).isChecked)
    }

    @Test
    fun downloadsShowTheirHeaderWithNothingDownloaded() {
        val list = open(DownloadsFragment()) as RecyclerView
        assertEquals(2, list.adapter?.itemCount)
    }

    @Test
    fun readerSettingsOpen() {
        val activity = Robolectric.buildActivity(FragmentActivity::class.java)
            .also { it.get().setTheme(R.style.Theme_LectorManga) }
            .setup().get()
        val sheet = ReaderSettingsSheet.newInstance(1)
        sheet.show(activity.supportFragmentManager, null)
        shadowOf(activity.mainLooper).idle()
        assertEquals(View.VISIBLE, sheet.requireView().findViewById<TextView>(R.id.dim_label).visibility)
    }

    /** The page on screen is asked for while it is still being preloaded. */
    @Test
    fun aPageAskedForTwiceIsDownloadedOnce() = runBlocking {
        val requests = AtomicInteger()
        suwayomi.onPageRequest = { requests.incrementAndGet() }
        val source = ReaderPageSource(
            app, 9, null, listOf("/page/9/0"),
            app.container.safStorage, app.container.httpClient.authClient, app.container.suwayomiApi,
        )
        source.open()
        List(4) { async { source.loadPage(0) } }.awaitAll()
        assertEquals(1, requests.get())
        source.close()
    }

    /** Regression: `contentWarning` was read as a boolean, so the list of sources never loaded. */
    @Test
    fun sourcesAreRead() = runBlocking {
        assertEquals(listOf("SAFE"), app.container.suwayomiApi.sources().map { it.contentWarning })
    }

    @Test
    fun globalSearchAsksEachSiteOnce() {
        listOf("all", "en", "es", "fr").forEach { suwayomi.sources += "MangaDex" to it }
        suwayomi.sources += "TuManga" to "es"
        app.container.prefs.searchLanguage = "es"

        val activity = Robolectric
            .buildActivity(GlobalSearchActivity::class.java, GlobalSearchActivity.createIntent(app, "one piece"))
            .setup().get()
        val status = activity.findViewById<TextView>(R.id.status_text)
        waitFor(activity) { status.text.startsWith("Listo") }

        assertEquals(setOf("0", "MangaDex-es", "TuManga-es"), suwayomi.searchedSources.toSet())
        assertEquals(3, suwayomi.searchedSources.size)
        val language = activity.findViewById<TextView>(R.id.chip_language)
        assertEquals(View.VISIBLE, language.visibility)
        assertEquals("Idioma: Español", language.text)
    }

    @Test
    fun theSheetOfATitleGrowsWhileSourcesAnswer() {
        listOf("Uno", "Dos", "Tres").forEach {
            suwayomi.sources += it to "es"
            suwayomi.searchResults["$it-es"] = listOf("Real")
        }
        val last = CountDownLatch(1)
        suwayomi.onSearch = { source, _ -> if (source == "Tres-es") last.await(20, TimeUnit.SECONDS) }

        val activity = Robolectric
            .buildActivity(GlobalSearchActivity::class.java, GlobalSearchActivity.createIntent(app, "real"))
            .setup().get()
        val list = activity.findViewById<RecyclerView>(R.id.recycler)
        val adapter = list.adapter as HomeAdapter
        fun position() = adapter.currentList.indexOfFirst { it.key == "matches" }
        fun shelf() = list.findViewHolderForAdapterPosition(position())?.itemView as RecyclerView?
        fun cards() = (adapter.currentList.getOrNull(position()) as? HomeRow.Shelf)?.cards.orEmpty()
        waitFor(activity) { activity.findViewById<TextView>(R.id.status_text).text.contains("(3/4)") }
        // The best matches do not wait for the slow one any longer.
        shadowOf(activity.mainLooper).idleFor(3, TimeUnit.SECONDS)
        waitFor(activity) { cards().firstOrNull()?.subtitle == "En 2 fuentes" && (shelf()?.childCount ?: 0) > 0 }
        waitFor(activity) { shelf()?.getChildAt(0)?.findViewById<TextView>(R.id.title)?.text == "Real" }
        shelf()!!.getChildAt(0).performClick()
        shadowOf(activity.mainLooper).idle()

        val sheet = activity.supportFragmentManager.fragments.filterIsInstance<MatchSourcesSheet>().single()
        val entries = sheet.requireView().findViewById<ViewGroup>(R.id.entries)
        val pending = sheet.requireView().findViewById<TextView>(R.id.pending)
        assertEquals(2, entries.childCount)
        assertEquals(View.VISIBLE, pending.visibility)
        val first = entries.getChildAt(0)

        last.countDown()
        waitFor(activity) { entries.childCount == 3 }
        assertEquals(View.GONE, pending.visibility)
        assertSame(first, entries.getChildAt(0))
    }

    @Test
    fun aSearchSentWhileTheCatalogueLoadsWins() {
        suwayomi.popularResults["Uno-es"] = listOf("Popular")
        suwayomi.searchResults["Uno-es"] = listOf("Found")
        val popular = CountDownLatch(1)
        suwayomi.onSearch = { _, type -> if (type == "POPULAR") popular.await(20, TimeUnit.SECONDS) }

        val activity = Robolectric
            .buildActivity(
                SourceCatalogActivity::class.java,
                SourceCatalogActivity.createIntent(app, "Uno-es", "Uno", supportsLatest = true),
            )
            .setup().get()
        val chips = activity.findViewById<FlowGroup>(R.id.mode_chips)
        val adapter = activity.findViewById<RecyclerView>(R.id.recycler).adapter as MangaCardAdapter
        assertEquals(R.id.chip_popular, chips.checkedId)
        waitFor(activity) { suwayomi.searchedSources.size == 1 }

        val input = activity.findViewById<EditText>(R.id.search_input)
        input.setText("found")
        input.onEditorAction(EditorInfo.IME_ACTION_SEARCH)
        assertEquals(View.NO_ID, chips.checkedId)
        waitFor(activity) { adapter.currentList.map { it.title } == listOf("Found") }

        // The late answer changes nothing.
        popular.countDown()
        Thread.sleep(300)
        shadowOf(activity.mainLooper).idle()
        assertEquals(listOf("Found"), adapter.currentList.map { it.title })
        assertEquals(View.GONE, activity.findViewById<View>(R.id.progress).visibility)

        activity.findViewById<View>(R.id.chip_popular).performClick()
        assertEquals(R.id.chip_popular, chips.checkedId)
        waitFor(activity) { adapter.currentList.map { it.title } == listOf("Popular") }
    }

    @Test
    fun aClearedGroupOfChipsTakesTheSameChipAgain() {
        val context = ContextThemeWrapper(app, R.style.Theme_LectorManga)
        val group = FlowGroup(context)
        val chip = RadioButton(context).apply { id = R.id.chip_popular }
        group.addView(chip)
        val chosen = ArrayList<Int>()
        group.onChecked = { chosen += it }
        group.check(chip.id)

        group.clearCheck()
        assertFalse(chip.isChecked)
        assertEquals(View.NO_ID, group.checkedId)
        assertTrue(chosen.isEmpty())

        chip.performClick()
        assertEquals(listOf(chip.id), chosen)
    }

    private fun read(id: Int, at: LocalDateTime) {
        suwayomi.mangas[1] = "Vagabond"
        suwayomi.chapters[id] = FakeSuwayomi.FakeChapter(
            id, 1, "Cap. $id", isRead = true, lastReadAtSeconds = at.atZone(ZoneId.systemDefault()).toEpochSecond(),
        )
    }

    private fun openHistory(): HistoryActivity =
        Robolectric.buildActivity(HistoryActivity::class.java).setup().visible().get()

    @Test
    @Config(sdk = [26, 34])
    fun theHistoryStartsWithTheMonth() {
        val now = LocalDateTime.now()
        read(1, now)
        read(2, now)
        val activity = openHistory()
        val list = activity.findViewById<RecyclerView>(R.id.rv_history)
        waitFor(activity) {
            list.findViewById<View>(R.id.month_content)?.visibility == View.VISIBLE &&
                list.adapter!!.itemCount > 1
        }

        fun text(id: Int) = list.findViewById<TextView>(id).text.toString()
        assertEquals("2", text(R.id.month_count))
        assertEquals("capítulos en 1 día.", text(R.id.month_summary))
        assertEquals("Vagabond", text(R.id.month_manga))
        assertTrue(text(R.id.month_day).endsWith("${now.dayOfMonth}, 2 capítulos"))
        assertFalse(list.findViewById<View>(R.id.btn_next_month).isEnabled)
        val panels = list.findViewById<MonthView>(R.id.month_view)
        assertEquals(1, panels.childCount)
        assertTrue(panels.getChildAt(0).contentDescription.endsWith(": Vagabond"))
        // Drawn and tapped, not only created.
        panels.draw(Canvas(Bitmap.createBitmap(panels.width, panels.height, Bitmap.Config.ARGB_8888)))
        panels.getChildAt(0).performClick()

        // The month before has nothing, but it was asked for.
        list.findViewById<View>(R.id.btn_previous_month).performClick()
        waitFor(activity) { list.findViewById<View>(R.id.month_total).visibility == View.GONE }
        assertTrue(list.findViewById<View>(R.id.btn_next_month).isEnabled)
    }

    @Test
    @Config(sdk = [26, 34])
    fun daysInARowDrawOneWidePanelAndCountTheOtherMangasApart() {
        val tuesday = LocalDateTime.now().minusMonths(1).with(TemporalAdjusters.firstInMonth(DayOfWeek.TUESDAY))
        read(1, tuesday)
        read(2, tuesday.plusDays(1))
        read(3, tuesday.plusDays(1))
        suwayomi.mangas[2] = "Frieren"
        suwayomi.chapters[4] = FakeSuwayomi.FakeChapter(
            4, 2, "Cap. 4", isRead = true,
            lastReadAtSeconds = tuesday.plusDays(1).atZone(ZoneId.systemDefault()).toEpochSecond(),
        )
        val activity = openHistory()
        val list = activity.findViewById<RecyclerView>(R.id.rv_history)
        waitFor(activity) { list.findViewById<View>(R.id.month_content)?.visibility == View.VISIBLE }

        val text = list.findViewById<TextView>(R.id.month_day).text.toString()
        assertTrue(text, text.endsWith(", 2 capítulos, y 1 de Frieren"))
        val panels = list.findViewById<MonthView>(R.id.month_view)
        assertEquals(1, panels.childCount)
        panels.draw(Canvas(Bitmap.createBitmap(panels.width, panels.height, Bitmap.Config.ARGB_8888)))
    }

    @Test
    fun theLastMonthShowsWhileThisOneIsEmpty() {
        read(1, LocalDateTime.now().minusMonths(1).withDayOfMonth(10))
        val activity = openHistory()
        val list = activity.findViewById<RecyclerView>(R.id.rv_history)
        waitFor(activity) { list.findViewById<View>(R.id.month_content)?.visibility == View.VISIBLE }
        assertEquals("1", list.findViewById<TextView>(R.id.month_count).text)
        assertTrue(list.findViewById<View>(R.id.btn_next_month).isEnabled)
    }

    @Test
    fun theHistoryWorksWithoutTheMonth() {
        read(1, LocalDateTime.now())
        suwayomi.failReadings = true
        val activity = openHistory()
        val list = activity.findViewById<RecyclerView>(R.id.rv_history)
        // The header, the day and the reading.
        waitFor(activity) { "ReadingsBetween" in suwayomi.operations && list.adapter!!.itemCount == 3 }
        Thread.sleep(200)
        shadowOf(activity.mainLooper).idle()
        assertEquals(View.GONE, activity.findViewById<View>(R.id.status).visibility)
        assertTrue(list.findViewById<View>(R.id.month_content)?.visibility != View.VISIBLE)
    }

    /** Lets the main looper work until [done], or gives up. */
    private fun waitFor(activity: Activity, done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 10_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(activity.mainLooper).idle()
            Thread.sleep(10)
        }
        assertTrue(done())
    }

    @Test
    @Config(sdk = [26, 34])
    fun aTitleInTwoSourcesAsksWhereToOpenIt() {
        suwayomi.sources += "Uno" to "es"
        suwayomi.sources += "Dos" to "es"
        suwayomi.searchResults["Uno-es"] = listOf("Real", "Other")
        suwayomi.searchResults["Dos-es"] = listOf("REAL!")

        val activity = Robolectric
            .buildActivity(GlobalSearchActivity::class.java, GlobalSearchActivity.createIntent(app, "real"))
            .setup().get()
        val list = activity.findViewById<RecyclerView>(R.id.recycler)
        val adapter = list.adapter as HomeAdapter
        fun matches() = adapter.currentList.filterIsInstance<HomeRow.Shelf>().firstOrNull { it.key == "matches" }
        waitFor(activity) {
            activity.findViewById<TextView>(R.id.status_text).text.startsWith("Listo") &&
                adapter.currentList.none { it is HomeRow.Loading } && matches() != null
        }

        assertEquals(listOf("En 2 fuentes"), matches()!!.cards.map { it.subtitle })
        assertTrue(matches()!!.cards.none { it.key.startsWith("pending:") })

        val position = adapter.currentList.indexOfFirst { it.key == "matches" }
        fun shelf() = list.findViewHolderForAdapterPosition(position)?.itemView as RecyclerView?
        // The shelf compares its cards on its own: for a moment it still shows the ones loading, which open nothing.
        fun match() = shelf()?.getChildAt(0)?.takeIf { it.findViewById<TextView>(R.id.subtitle).text == "En 2 fuentes" }
        waitFor(activity) { match() != null }
        match()!!.performClick()
        shadowOf(activity.mainLooper).idle()

        val sheet = activity.supportFragmentManager.fragments.filterIsInstance<MatchSourcesSheet>().single()
        assertEquals(2, sheet.requireView().findViewById<ViewGroup>(R.id.entries).childCount)
    }

    /** Bound by hand: the whole home would ask AniList for its shelves. */
    @Test
    @Config(sdk = [26, 34])
    fun theNewsOfHomeOpen() {
        val activity = Robolectric.buildActivity(FragmentActivity::class.java)
            .also { it.get().setTheme(R.style.Theme_LectorManga) }
            .setup().get()
        var opened: String? = null
        val adapter = HomeAdapter(onOpen = { card, inLibrary -> if (inLibrary) opened = card.key }, onAction = {})
        val list = RecyclerView(activity).apply {
            layoutManager = LinearLayoutManager(activity)
            this.adapter = adapter
        }
        activity.setContentView(list)
        adapter.submitList(
            listOf(
                HomeRow.NewsHeader("Un capítulo esta semana."),
                HomeRow.NewsItem(UiMangaCard("7", "Vagabond"), "12.5", "ayer", last = true),
            ),
        )
        waitFor(activity) { list.childCount == 2 }

        val row = list.getChildAt(1)
        assertEquals("12.5", row.findViewById<TextView>(R.id.number).text)
        assertEquals("ayer", row.findViewById<TextView>(R.id.when_text).text)
        row.performClick()
        assertEquals("7", opened)
    }
}
