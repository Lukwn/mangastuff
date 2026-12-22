package com.lukwn.lectormanga.ui.manga

import androidx.test.core.app.ApplicationProvider
import com.lukwn.lectormanga.FakeSuwayomi
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.closeOnceOpen
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.network.ServerDownload
import com.lukwn.lectormanga.data.network.ServerDownloadChapter
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

private fun entry(id: Int, state: String, progress: Float = 0f) =
    ServerDownload(state, progress, ServerDownloadChapter(id, mangaId = 1))

private fun queue(vararg entries: ServerDownload) = entries.associateBy { it.chapter.id }

class ServerDownloadDecisionsTest {
    @Test
    fun whatARowSays() {
        assertNull(serverMark(null, isDownloaded = false))
        assertEquals(ServerMark.Downloaded, serverMark(null, isDownloaded = true))
        assertEquals(ServerMark.Queued, serverMark(entry(1, "QUEUED"), isDownloaded = false))
        assertEquals(ServerMark.Downloading(45), serverMark(entry(1, "DOWNLOADING", 0.45f), isDownloaded = false))
        assertEquals(ServerMark.Failed, serverMark(entry(1, "ERROR"), isDownloaded = false))
        assertEquals(ServerMark.Downloaded, serverMark(entry(1, "FINISHED"), isDownloaded = false))
    }

    @Test
    fun onlyWhatIsMissingIsAskedFor() {
        val chapters = (1..6).map { Chapter(id = it, mangaId = 1, name = "Cap. $it", isDownloaded = it == 1) }
        val queue = queue(entry(2, "QUEUED"), entry(3, "DOWNLOADING"), entry(4, "ERROR"), entry(5, "FINISHED"))
        assertEquals(listOf(4, 6), chaptersToAskFor(chapters, queue).map { it.id })
    }

    @Test
    fun whenToKeepAskingAndToReload() {
        assertTrue(keepPolling(queue(entry(1, "ERROR"), entry(2, "QUEUED"))))
        assertFalse(keepPolling(queue(entry(1, "ERROR"))))
        assertFalse(keepPolling(emptyMap()))
        assertTrue(hasLeftQueue(queue(entry(1, "QUEUED")), emptyMap()))
        assertFalse(hasLeftQueue(queue(entry(1, "QUEUED")), queue(entry(1, "DOWNLOADING"))))
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = LectorMangaApp::class)
class ServerDownloadRequestTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val suwayomi = FakeSuwayomi()

    @Before
    fun setUp() {
        suwayomi.start()
        suwayomi.mangas[1] = "Vagabond"
        suwayomi.chapters[1] = FakeSuwayomi.FakeChapter(1, 1, "Cap. 1")
        app.container.prefs.serverUrl = suwayomi.url
        app.container.prefs.setTokens("access", "refresh", "me")
    }

    @After
    fun tearDown() {
        app.container.db.closeOnceOpen()
        suwayomi.stop()
    }

    private fun request() = runBlocking {
        requestServerDownload(app.container.suwayomiApi, listOf(1)) { app.container.suwayomiApi.mangaChapters(1) }
    }

    @Test
    fun anErrorAfterQueueingCountsAsSuccess() {
        suwayomi.enqueueTimesOut = true
        assertEquals(1, request().accepted)
    }

    @Test
    fun anErrorAfterFinishingCountsAsSuccess() {
        suwayomi.enqueueFails = true
        suwayomi.chapters.getValue(1).isDownloaded = true
        assertEquals(1, request().accepted)
    }

    @Test
    fun anErrorThatQueuedNothingFails() {
        suwayomi.enqueueFails = true
        val failed = request()
        assertEquals(0, failed.accepted)
        assertNotNull(failed.error)

        // Nor does the earlier failure still in the queue count.
        suwayomi.serverQueue[1] = FakeSuwayomi.FakeDownload(state = "ERROR")
        assertEquals(0, request().accepted)
    }

    @Test
    fun theQueueIsReadAndEmptied() = runBlocking {
        val api = app.container.suwayomiApi
        assertEquals(listOf(1), api.enqueueServerDownloads(listOf(1)).map { it.chapter.id })
        assertEquals("QUEUED", api.serverDownloads().single().state)
        assertEquals(emptyList<ServerDownload>(), api.dequeueServerDownloads(listOf(1)))
    }
}
