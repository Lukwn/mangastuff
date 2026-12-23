package com.lukwn.lectormanga

import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.work.ListenableWorker
import androidx.work.testing.TestListenableWorkerBuilder
import com.lukwn.lectormanga.data.db.DownloadTaskEntity
import com.lukwn.lectormanga.data.db.LocalChapterEntity
import com.lukwn.lectormanga.data.download.ChapterDownloadWorker
import com.lukwn.lectormanga.data.download.ImportResult
import com.lukwn.lectormanga.data.storage.SanitizeFilename
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import okhttp3.Request
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The real app container against a fake server and a fake storage provider. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class OfflineLibraryTest {
    @get:Rule
    val temp = TemporaryFolder()

    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val container get() = app.container
    private val library get() = container.db.localLibraryDao()
    private val suwayomi = FakeSuwayomi()
    private lateinit var folder: File

    @Before
    fun setUp() {
        folder = temp.newFolder("Manga")
        val provider = Robolectric.setupContentProvider(FakeStorageProvider::class.java, FakeStorageProvider.AUTHORITY)
        provider.root = folder
        app.contentResolver.takePersistableUriPermission(
            provider.treeUri,
            Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION,
        )
        suwayomi.start()
        suwayomi.mangas[1] = "One: Piece"
        addChapter(10, "Cap. 1")
        addChapter(11, "Cap. 2")
        addChapter(12, "Cap. 3")
        container.prefs.serverUrl = suwayomi.url
        container.prefs.downloadTreeUri = provider.treeUri.toString()
    }

    @After
    fun tearDown() {
        container.db.closeOnceOpen()
        suwayomi.stop()
    }

    private fun addChapter(id: Int, name: String, mangaId: Int = 1) {
        suwayomi.chapters[id] = FakeSuwayomi.FakeChapter(id, mangaId, name)
    }

    /** A file as written by v1.1.1 and earlier: no metadata inside. */
    private fun writeLegacyCbz(manga: String, chapter: String, id: Int): File {
        val dir = File(folder, SanitizeFilename.mangaFolderName(manga)).apply { mkdirs() }
        return File(dir, SanitizeFilename.chapterCbzName(chapter, id)).apply {
            ZipOutputStream(outputStream()).use { zip ->
                for (page in 1..3) {
                    zip.putNextEntry(ZipEntry("%03d.jpg".format(page)))
                    zip.write(ByteArray(32))
                    zip.closeEntry()
                }
            }
        }
    }

    private suspend fun enqueue(vararg ids: Int) = container.db.downloadDao().upsertAll(
        ids.mapIndexed { index, id ->
            DownloadTaskEntity(
                chapterId = id,
                mangaId = 1,
                mangaTitle = suwayomi.mangas.getValue(1),
                chapterName = suwayomi.chapters.getValue(id).name,
                enqueuedAt = index.toLong(),
            )
        },
    )

    private suspend fun runDownloads(): ListenableWorker.Result = withContext(Dispatchers.IO) {
        TestListenableWorkerBuilder<ChapterDownloadWorker>(app).build().doWork()
    }

    @Test
    fun aDownloadKeepsTheOwnCoverOffline() = runBlocking {
        val own = "11111111-1111-4111-8111-111111111111"
        suwayomi.mangaMetas[1] = mapOf("lector.cover" to own)
        suwayomi.covers[own] = "own".toByteArray()
        enqueue(10)
        runDownloads()
        assertEquals("1-$own.jpg", File(library.getManga(1)!!.coverLocalPath!!).name)
    }

    private suspend fun forgetEverything() {
        for (chapter in library.getAllChapters()) library.deleteChapter(chapter.id)
        library.deleteManga(1)
    }

    private suspend fun waitUntil(condition: suspend () -> Boolean) = withTimeout(10_000) {
        while (!condition()) delay(20)
    }

    @Test
    fun recoversFilesOfOlderVersionsWithTheirProgress() = runBlocking {
        writeLegacyCbz("One: Piece", "Cap. 1", 10)
        writeLegacyCbz("One: Piece", "Cap. 2", 11)
        suwayomi.chapters.getValue(10).isRead = true
        suwayomi.chapters.getValue(11).lastPageRead = 2

        assertEquals(ImportResult(imported = 2), container.libraryImporter.scan())

        assertEquals("One: Piece", library.getManga(1)?.title)
        assertTrue(library.getChapter(10)!!.isRead)
        val second = library.getChapter(11)!!
        assertEquals(2, second.lastPageRead)
        assertEquals(3, second.pageCount)
        // The stored URI must be usable by the reader.
        container.safStorage.openSeekableZip(second.cbzUri).use { assertEquals(3, it.pages.size) }
        // Scanning again finds nothing new.
        assertEquals(ImportResult(), container.libraryImporter.scan())
        assertEquals(container.prefs.downloadTreeUri, container.prefs.importedTreeUri)
    }

    @Test
    fun filesWithoutMetadataWaitForTheServer() = runBlocking {
        writeLegacyCbz("One: Piece", "Cap. 1", 10)
        suwayomi.down = true
        assertEquals(ImportResult(needServer = 1), container.libraryImporter.scan())
        assertNull(container.prefs.importedTreeUri)

        suwayomi.down = false
        assertEquals(ImportResult(imported = 1), container.libraryImporter.scan())
    }

    @Test
    fun downloadsSurviveReinstallingEvenOffline() = runBlocking {
        enqueue(10, 11)
        assertEquals(ListenableWorker.Result.success(), runDownloads())
        assertEquals(setOf(10, 11), library.getAllChapters().map { it.id }.toSet())

        forgetEverything()
        suwayomi.down = true
        assertEquals(ImportResult(imported = 2), container.libraryImporter.scan())

        val chapter = library.getChapter(10)!!
        assertEquals("Cap. 1", chapter.name)
        // The metadata entry is not a page.
        assertEquals(4, chapter.pageCount)
        assertEquals("One: Piece", library.getManga(1)?.title)
    }

    @Test
    fun matchesByNameWhenTheServerWasRebuilt() = runBlocking {
        writeLegacyCbz("One: Piece", "Cap. 1", 500)
        // The same id is now a chapter of another manga.
        suwayomi.mangas[2] = "Naruto"
        addChapter(500, "Epilogo", mangaId = 2)

        assertEquals(ImportResult(imported = 1), container.libraryImporter.scan())
        assertEquals(listOf(10), library.getAllChapters().map { it.id })
    }

    @Test
    fun interruptedDownloadsAreNotImported() = runBlocking {
        val file = writeLegacyCbz("One: Piece", "Cap. 1", 10)
        file.writeBytes(file.readBytes().copyOf(60))
        assertEquals(ImportResult(unrecognized = 1), container.libraryImporter.scan())
        assertTrue(library.getAllChapters().isEmpty())
    }

    /** Regression: cancelling the chapter being downloaded stopped the whole queue. */
    @Test
    fun cancellingOneDownloadKeepsTheQueueGoing() = runBlocking {
        enqueue(10, 11, 12)
        suwayomi.onPageRequest = { id ->
            if (id == 10) runBlocking { container.downloadManager.cancelChapter(10) }
        }

        assertEquals(ListenableWorker.Result.success(), runDownloads())

        assertEquals(setOf(11, 12), library.getAllChapters().map { it.id }.toSet())
        assertTrue(container.db.downloadDao().getActiveChapterIds().isEmpty())
        val files = File(folder, SanitizeFilename.mangaFolderName("One: Piece")).list().orEmpty()
        assertEquals(2, files.size)
    }

    @Test
    fun progressIsKeptUntilTheServerConfirmsIt() = runBlocking {
        suwayomi.down = true
        container.progress.save(chapterId = 10, mangaId = 1, page = 3, isRead = true)
        waitUntil { container.db.pendingProgressDao().get(10) != null }
        assertTrue(container.progress.syncPending())

        suwayomi.down = false
        assertFalse(container.progress.syncPending())
        assertNull(container.db.pendingProgressDao().get(10))
        val chapter = suwayomi.chapters.getValue(10)
        assertEquals(3, chapter.lastPageRead)
        assertTrue(chapter.isRead)
    }

    /** Regression: a downloaded chapter opened at the old page and overwrote the web's. */
    @Test
    fun progressMadeOnTheWebReachesDownloadedChapters() = runBlocking {
        library.upsertChapter(
            LocalChapterEntity(id = 10, mangaId = 1, name = "Cap. 1", cbzUri = "x", cbzFileName = "x", cbzSizeBytes = 1, lastPageRead = 2),
        )
        suwayomi.chapters.getValue(10).apply {
            lastPageRead = 15
            lastReadAtSeconds = System.currentTimeMillis() / 1000L
        }
        container.progress.chapters(1)
        assertEquals(15, library.getChapter(10)?.lastPageRead)
    }

    /** Regression: the session token was sent to AniList when loading its covers. */
    @Test
    fun theTokenIsOnlySentToTheServer() {
        container.prefs.setTokens("access", "refresh")
        val thirdParty = MockWebServer().apply {
            enqueue(MockResponse())
            start()
        }
        MockWebServer().use { server ->
            server.enqueue(MockResponse())
            server.start()
            container.prefs.serverUrl = server.url("/").toString()
            val client = container.httpClient.authClient
            client.newCall(Request.Builder().url(server.url("/api/v1/cover")).build()).execute().close()
            client.newCall(Request.Builder().url(thirdParty.url("/cover.jpg")).build()).execute().close()
            assertNotNull(server.takeRequest().getHeader("Authorization"))
            assertNull(thirdParty.takeRequest().getHeader("Authorization"))
        }
        thirdParty.shutdown()
    }
}
