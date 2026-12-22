package com.lukwn.lectormanga.data.download

import com.lukwn.lectormanga.data.db.AppDatabase
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.network.SuwayomiApi
import com.lukwn.lectormanga.data.prefs.AppPrefs
import com.lukwn.lectormanga.data.storage.SafStorageManager
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** The [count] unread chapters that follow [openedId] in reading order. */
fun chaptersAhead(chapters: List<Chapter>, openedId: Int, count: Int): List<Chapter> {
    val opened = chapters.find { it.id == openedId } ?: return emptyList()
    return chapters
        .filter { it.sourceOrder > opened.sourceOrder && !it.isRead }
        .sortedBy { it.sourceOrder }
        .take(count)
}

/**
 * What reading downloads and deletes by itself. In [scope], so that closing the reader does not
 * stop it; a failure is not worth bothering the reader with.
 */
class ReadingDownloads(
    private val prefs: AppPrefs,
    private val api: SuwayomiApi,
    private val db: AppDatabase,
    private val safStorage: SafStorageManager,
    private val downloads: LocalDownloadManager,
    private val scope: CoroutineScope,
    private val isMetered: () -> Boolean,
) {
    /** Queues the next chapters of a manga of the library. */
    fun onChapterOpened(mangaId: Int, chapterId: Int, chapters: List<Chapter>): Job = quietly {
        val count = prefs.downloadAhead
        if (count <= 0 || prefs.offlineMode || isMetered() || !safStorage.hasValidDownloadFolder()) return@quietly
        val present = db.localLibraryDao().getChaptersForManga(mangaId).mapTo(HashSet()) { it.id }
        present += db.downloadDao().getActiveChapterIds()
        val missing = chaptersAhead(chapters, chapterId, count).filter { it.id !in present }
        if (missing.isEmpty()) return@quietly
        val manga = api.manga(mangaId)
        if (!manga.inLibrary) return@quietly
        downloads.enqueueChapters(mangaId, manga.title, manga.thumbnailUrl, missing)
    }

    /**
     * Deletes the download of the chapter before the finished one. The finished one stays: it is
     * on screen, and it is the one to go back to.
     */
    fun onChapterFinished(chapterId: Int, orderedChapterIds: List<Int>): Job = quietly {
        if (!prefs.deleteReadDownloads) return@quietly
        val previous = orderedChapterIds.getOrNull(orderedChapterIds.indexOf(chapterId) - 1) ?: return@quietly
        val local = db.localLibraryDao().getChapter(previous) ?: return@quietly
        // With the microSD out the file would stay, forgotten.
        if (!local.isRead || local.isBookmarked || !safStorage.exists(local.cbzUri)) return@quietly
        downloads.deleteLocalChapter(previous)
    }

    private fun quietly(work: suspend () -> Unit): Job = scope.launch {
        try {
            work()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            // The next chapter opened or finished tries again.
        }
    }
}
