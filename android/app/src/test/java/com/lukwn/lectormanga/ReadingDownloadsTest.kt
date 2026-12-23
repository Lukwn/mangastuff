package com.lukwn.lectormanga

import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.db.LocalChapterEntity
import com.lukwn.lectormanga.data.download.ReadingDownloads
import com.lukwn.lectormanga.data.download.chaptersAhead
import com.lukwn.lectormanga.data.network.Chapter
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

private fun chapter(id: Int, isRead: Boolean = false, number: Double = -1.0, scanlator: String? = null) = Chapter(
    id = id, mangaId = 1, name = "Cap. $id", sourceOrder = id, isRead = isRead,
    chapterNumber = number, scanlator = scanlator,
)

/** 1A 1B 2A 2B 3B 4A 4B. */
private val copied = listOf(1 to "A", 1 to "B", 2 to "A", 2 to "B", 3 to "B", 4 to "A", 4 to "B")
    .mapIndexed { index, (number, group) -> chapter(index + 1, number = number.toDouble(), scanlator = group) }

class ChaptersAheadTest {
    /** As the server sends them: last first. */
    private val chapters = listOf(chapter(5), chapter(4), chapter(3, isRead = true), chapter(2), chapter(1))

    @Test
    fun theNextUnreadOnesInReadingOrder() {
        assertEquals(listOf(4, 5), chaptersAhead(chapters, openedId = 2, count = 3).map { it.id })
        assertEquals(listOf(2), chaptersAhead(chapters, openedId = 1, count = 1).map { it.id })
        assertEquals(emptyList<Int>(), chaptersAhead(chapters, openedId = 5, count = 3).map { it.id })
        assertEquals(emptyList<Int>(), chaptersAhead(chapters, openedId = 99, count = 3).map { it.id })
    }

    @Test
    fun oneCopyOfEachChapterStayingWithTheGroup() {
        assertEquals(listOf(3, 5, 7), chaptersAhead(copied, openedId = 1, count = 3).map { it.id })
        assertEquals(listOf(4, 5, 7), chaptersAhead(copied, openedId = 2, count = 3).map { it.id })
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = LectorMangaApp::class)
class ReadingDownloadsTest {
    @get:Rule
    val temp = TemporaryFolder()

    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val container get() = app.container
    private val library get() = container.db.localLibraryDao()
    private val suwayomi = FakeSuwayomi()
    private val chapters = (1..4).map { chapter(it) }

    private val reading by lazy {
        ReadingDownloads(
            container.prefs, container.suwayomiApi, container.db, container.safStorage,
            container.downloadManager, container.appScope,
        )
    }

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        val provider = Robolectric.setupContentProvider(FakeStorageProvider::class.java, FakeStorageProvider.AUTHORITY)
        provider.root = temp.newFolder("Manga")
        app.contentResolver.takePersistableUriPermission(
            provider.treeUri,
            Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION,
        )
        suwayomi.start()
        suwayomi.mangas[1] = "Vagabond"
        container.prefs.serverUrl = suwayomi.url
        container.prefs.downloadTreeUri = provider.treeUri.toString()
        container.prefs.downloadAhead = 2
        container.prefs.deleteReadDownloads = true
    }

    @After
    fun tearDown() {
        container.db.closeOnceOpen()
        suwayomi.stop()
    }

    private fun open(chapterId: Int = 1): List<Int> = runBlocking {
        reading.onChapterOpened(1, chapterId, chapters).join()
        container.db.downloadDao().getActiveChapterIds().sorted()
    }

    @Test
    fun openingAChapterQueuesTheNextOnes() {
        assertEquals(listOf(2, 3), open())
    }

    @Test
    fun nothingIsQueuedWhenItShouldNotBe() {
        container.prefs.downloadAhead = 0
        assertEquals(emptyList<Int>(), open())
        container.prefs.downloadAhead = 2

        container.prefs.offlineMode = true
        assertEquals(emptyList<Int>(), open())
        container.prefs.offlineMode = false

        suwayomi.notInLibrary += 1
        assertEquals(emptyList<Int>(), open())
        suwayomi.notInLibrary.clear()

        container.prefs.downloadTreeUri = null
        assertEquals(emptyList<Int>(), open())
    }

    @Test
    fun aCopyOfADownloadedChapterIsNotAskedFor() {
        download(4)
        runBlocking { reading.onChapterOpened(1, 1, copied).join() }
        assertEquals(listOf(5), runBlocking { container.db.downloadDao().getActiveChapterIds() })
    }

    @Test
    fun finishingDeletesTheChapterBeforeNotTheCopy() {
        (1..3).forEach { download(it, isRead = true) }
        runBlocking { reading.onChapterFinished(3, copied).join() }
        assertEquals(listOf(2, 3), runBlocking { library.getAllChapters().map { it.id }.sorted() })
    }

    @Test
    fun whatIsAlreadyDownloadedIsNotAskedFor() {
        download(2)
        download(3)
        assertEquals(emptyList<Int>(), open())
        assertEquals(emptyList<String>(), suwayomi.operations.filter { it == "Manga" })
    }

    private fun download(id: Int, isRead: Boolean = false, isBookmarked: Boolean = false) = runBlocking {
        val file = container.safStorage.createChapterCbzStream("Vagabond", "Cap. $id", id)
        file.outputStream.use { it.write(1) }
        library.upsertChapter(
            LocalChapterEntity(
                id = id, mangaId = 1, name = "Cap. $id", sourceOrder = id, cbzUri = file.document.uri.toString(),
                cbzFileName = file.fileName, cbzSizeBytes = 1, isRead = isRead, isBookmarked = isBookmarked,
            ),
        )
    }

    private fun finish(chapterId: Int): List<Int> = runBlocking {
        reading.onChapterFinished(chapterId, chapters).join()
        library.getAllChapters().map { it.id }.sorted()
    }

    @Test
    fun finishingAChapterDeletesOnlyTheOneBefore() {
        (1..3).forEach { download(it, isRead = true) }
        assertEquals(listOf(1, 3), finish(3))
    }

    @Test
    fun whatIsKept() {
        download(1, isRead = false)
        download(2, isRead = true, isBookmarked = true)
        download(3, isRead = true)
        assertEquals(listOf(1, 2, 3), finish(1))
        assertEquals(listOf(1, 2, 3), finish(2))
        assertEquals(listOf(1, 2, 3), finish(3))
        container.prefs.deleteReadDownloads = false
        assertEquals(listOf(1, 2, 3), finish(4))
    }
}
