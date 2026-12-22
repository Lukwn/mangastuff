package com.lukwn.lectormanga

import android.view.ContextThemeWrapper
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import androidx.fragment.app.Fragment
import androidx.fragment.app.FragmentActivity
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import com.lukwn.lectormanga.ui.auth.LoginActivity
import com.lukwn.lectormanga.ui.browse.BrowseFragment
import com.lukwn.lectormanga.ui.browse.GlobalSearchActivity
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
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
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
        val deadline = System.currentTimeMillis() + 10_000
        while (!status.text.startsWith("Listo") && System.currentTimeMillis() < deadline) {
            shadowOf(activity.mainLooper).idle()
            Thread.sleep(10)
        }

        assertEquals(setOf("0", "MangaDex-es", "TuManga-es"), suwayomi.searchedSources.toSet())
        assertEquals(3, suwayomi.searchedSources.size)
        val language = activity.findViewById<TextView>(R.id.chip_language)
        assertEquals(View.VISIBLE, language.visibility)
        assertEquals("Idioma: Español", language.text)
    }
}
