package com.lukwn.lectormanga

import android.os.Looper
import android.view.View
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import com.lukwn.lectormanga.data.discover.Recommender
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import java.time.Duration
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowDialog
import org.robolectric.shadows.ShadowToast

/** What the manga page shows about the chapters the server downloads. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = LectorMangaApp::class, qualifiers = "h2000dp")
class MangaServerDownloadsTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()

    @Before
    fun setUp() {
        suwayomi.start()
        suwayomi.mangas[1] = "Vagabond"
        // So that nothing is asked to AniList.
        suwayomi.mangaMetas[1] = mapOf(
            Recommender.ANILIST_ID_META to Recommender.encodeAniListId(null, System.currentTimeMillis() / 1000L),
        )
        suwayomi.chapters[1] = FakeSuwayomi.FakeChapter(1, 1, "Uno", isDownloaded = true)
        suwayomi.chapters[2] = FakeSuwayomi.FakeChapter(2, 1, "Dos")
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
    }

    @After
    fun tearDown() {
        app.container.db.closeOnceOpen()
        suwayomi.stop()
    }

    private fun open(): MangaDetailActivity = Robolectric
        .buildActivity(MangaDetailActivity::class.java, MangaDetailActivity.createIntent(app, 1, "Vagabond"))
        .setup().get()

    private fun rows(activity: MangaDetailActivity): List<View> {
        val list = activity.findViewById<RecyclerView>(R.id.rv_chapters)
        return (0 until list.childCount).map(list::getChildAt)
            .filter { it.findViewById<View>(R.id.chapter_meta) != null }
    }

    /** The meta line of the chapter with this name; empty while it is not there. */
    private fun meta(activity: MangaDetailActivity, name: String): String = rows(activity)
        .firstOrNull { it.findViewById<TextView>(R.id.chapter_name).text.toString() == name }
        ?.findViewById<TextView>(R.id.chapter_meta)?.text?.toString().orEmpty()

    /** Lets time pass, so that the next poll happens, until [done]. */
    private fun waitFor(done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 10_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(250))
            Thread.sleep(10)
        }
        assertTrue(done())
    }

    private fun pass(seconds: Long) = repeat(seconds.toInt() * 4) {
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(250))
        Thread.sleep(10)
    }

    private fun polls() = suwayomi.operations.count { it == "DownloadStatus" }

    private fun options(activity: MangaDetailActivity, chapter: String): List<String> {
        rows(activity).first { it.findViewById<TextView>(R.id.chapter_name).text.toString() == chapter }
            .findViewById<View>(R.id.row_content).performLongClick()
        return dialogItems()
    }

    private fun dialogItems(): List<String> {
        shadowOf(Looper.getMainLooper()).idle()
        val list = (ShadowDialog.getLatestDialog() as android.app.AlertDialog).listView
        return (0 until list.adapter.count).map { list.adapter.getItem(it).toString() }
    }

    private fun choose(item: String) {
        val list = (ShadowDialog.getLatestDialog() as android.app.AlertDialog).listView
        val position = dialogItems().indexOf(item)
        list.performItemClick(null, position, position.toLong())
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test
    fun theRowFollowsTheDownloadOnTheServer() {
        suwayomi.serverQueue[2] = FakeSuwayomi.FakeDownload()
        val activity = open()
        waitFor { "Servidor: en cola" in meta(activity, "Dos") }
        assertTrue("En el servidor" in meta(activity, "Uno"))

        suwayomi.serverQueue.getValue(2).apply {
            state = "DOWNLOADING"
            progress = 0.45
        }
        waitFor { "Servidor: 45 %" in meta(activity, "Dos") }

        suwayomi.chapters.getValue(2).isDownloaded = true
        suwayomi.serverQueue.clear()
        waitFor { "En el servidor" in meta(activity, "Dos") }
        assertFalse("FetchMangaAndChapters" in suwayomi.operations)

        // Nothing active: nothing more is asked.
        val asked = polls()
        pass(6)
        assertEquals(asked, polls())
    }

    @Test
    fun aFailedOneIsNotPolledAndCanBeRetried() {
        suwayomi.serverQueue[2] = FakeSuwayomi.FakeDownload(state = "ERROR")
        val activity = open()
        waitFor { "Servidor: error" in meta(activity, "Dos") }
        val asked = polls()
        pass(6)
        assertEquals(asked, polls())

        assertTrue("Reintentar en el servidor" in options(activity, "Dos"))
        suwayomi.enqueueTimesOut = true
        choose("Reintentar en el servidor")
        waitFor { "Servidor: en cola" in meta(activity, "Dos") }

        assertTrue("Cancelar la descarga en el servidor" in options(activity, "Dos"))
        choose("Cancelar la descarga en el servidor")
        waitFor { "Servidor" !in meta(activity, "Dos") }
        assertTrue(suwayomi.serverQueue.isEmpty())
    }

    private fun description(activity: MangaDetailActivity, name: String): String = rows(activity)
        .first { it.findViewById<TextView>(R.id.chapter_name).text.toString() == name }
        .contentDescription.toString()

    @Test
    fun aChapterIsBookmarkedFromItsOptions() {
        val library = app.container.db.localLibraryDao()
        kotlinx.coroutines.runBlocking {
            library.upsertChapter(
                com.lukwn.lectormanga.data.db.LocalChapterEntity(
                    id = 2, mangaId = 1, name = "Dos", cbzUri = "content://none/2", cbzFileName = "2.cbz",
                    cbzSizeBytes = 1,
                ),
            )
        }
        fun downloadMarked() = kotlinx.coroutines.runBlocking { library.getChapter(2)!!.isBookmarked }
        val activity = open()
        waitFor { "En el servidor" in meta(activity, "Uno") }
        fun row() = rows(activity).first { it.findViewById<TextView>(R.id.chapter_name).text.toString() == "Dos" }
        val height = row().height

        assertTrue("Añadir marcador" in options(activity, "Dos"))
        choose("Añadir marcador")
        waitFor { suwayomi.chapters.getValue(2).isBookmarked && "Marcador" in description(activity, "Dos") }
        assertTrue(downloadMarked())
        assertTrue(row().findViewById<TextView>(R.id.chapter_name).compoundDrawablesRelative[0] != null)
        assertEquals(height, row().height)

        assertTrue("Quitar marcador" in options(activity, "Dos"))
        suwayomi.down = true
        choose("Quitar marcador")
        waitFor { ShadowToast.getTextOfLatestToast() != null }
        assertEquals(
            "No se pudo cambiar el marcador: El servidor ha fallado. Vuelve a probar en unos minutos.",
            ShadowToast.getTextOfLatestToast(),
        )
        waitFor { "Marcador" in description(activity, "Dos") }
        assertTrue(downloadMarked())
    }

    @Test
    fun theBulkMenuAsksOnlyForWhatIsMissing() {
        val activity = open()
        waitFor { "En el servidor" in meta(activity, "Uno") }
        assertFalse("Descargar en el servidor" in options(activity, "Uno"))

        activity.findViewById<View>(R.id.btn_download_menu).performClick()
        choose("En el servidor…")
        choose("Todos")
        waitFor { "Servidor: en cola" in meta(activity, "Dos") }
        assertEquals(setOf(2), suwayomi.serverQueue.keys)
    }

    @Test
    fun withoutThePermissionThereIsNothingToAskOfTheServer() {
        val claims = """{"sub":"2","roles":["USER"],"permissions":[]}"""
        val payload = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(claims.toByteArray())
        app.container.prefs.setTokens("e30.$payload.sig", "refresh", "sister")
        suwayomi.serverQueue[2] = FakeSuwayomi.FakeDownload()

        val activity = open()
        waitFor { "En el servidor" in meta(activity, "Uno") }
        pass(4)
        assertFalse("Servidor" in meta(activity, "Dos"))
        assertTrue(options(activity, "Dos").none { "servidor" in it })
        activity.findViewById<View>(R.id.btn_download_menu).performClick()
        assertTrue(dialogItems().none { "servidor" in it })
        assertTrue("Todos" in dialogItems())
        assertEquals(0, polls())
    }

    @Test
    fun offlineThereIsNothingAboutTheServer() {
        app.container.prefs.offlineMode = true
        kotlinx.coroutines.runBlocking {
            app.container.db.localLibraryDao().upsertChapter(
                com.lukwn.lectormanga.data.db.LocalChapterEntity(
                    id = 1, mangaId = 1, name = "Uno", cbzUri = "content://none/1", cbzFileName = "1.cbz",
                    cbzSizeBytes = 1,
                ),
            )
        }
        val activity = open()
        waitFor { meta(activity, "Uno").isNotEmpty() }
        assertFalse("En el servidor" in meta(activity, "Uno"))
        assertTrue(options(activity, "Uno").none { "servidor" in it })
        activity.findViewById<View>(R.id.btn_download_menu).performClick()
        assertTrue(dialogItems().none { "servidor" in it })
        assertEquals(0, polls())
    }
}
