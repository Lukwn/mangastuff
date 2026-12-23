package com.lukwn.lectormanga.data.download

import com.lukwn.lectormanga.data.db.AppDatabase
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.network.NumberedChapter
import com.lukwn.lectormanga.data.network.SuwayomiApi
import com.lukwn.lectormanga.data.prefs.AppPrefs
import com.lukwn.lectormanga.data.storage.SafStorageManager
import com.lukwn.lectormanga.ui.common.copiesOf
import com.lukwn.lectormanga.ui.common.nextChapter
import com.lukwn.lectormanga.ui.common.previousChapter
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** The [count] unread chapters the reader would go through after [openedId], one copy of each. */
fun chaptersAhead(chapters: List<Chapter>, openedId: Int, count: Int): List<Chapter> {
    val sorted = chapters.sortedBy { it.sourceOrder }
    var current = sorted.find { it.id == openedId } ?: return emptyList()
    val ahead = ArrayList<Chapter>()
    while (ahead.size < count) {
        current = nextChapter(sorted, current) ?: break
        if (!current.isRead) ahead += current
    }
    return ahead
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
) {
    /** Queues the next chapters of a manga of the library. */
    fun onChapterOpened(mangaId: Int, chapterId: Int, chapters: List<Chapter>): Job = quietly {
        val count = prefs.downloadAhead
        if (count <= 0 || prefs.offlineMode || !safStorage.hasValidDownloadFolder()) return@quietly
        val present = db.localLibraryDao().getChaptersForManga(mangaId).mapTo(HashSet()) { it.id }
        present += db.downloadDao().getActiveChapterIds()
        // Nor a second copy of one that another group's download already covers.
        val missing = chaptersAhead(chapters, chapterId, count).filter { chapter ->
            chapter.id !in present && copiesOf(chapters, chapter.id).none { it.id in present }
        }
        if (missing.isEmpty()) return@quietly
        val manga = api.manga(mangaId)
        if (!manga.inLibrary) return@quietly
        downloads.enqueueChapters(mangaId, manga.title, manga.thumbnailUrl, missing)
    }

    /**
     * Deletes the download of the chapter before the finished one. The finished one stays: it is
     * on screen, and it is the one to go back to.
     */
    fun onChapterFinished(chapterId: Int, chapters: List<NumberedChapter>): Job = quietly {
        if (!prefs.deleteReadDownloads) return@quietly
        val finished = chapters.find { it.id == chapterId } ?: return@quietly
        val previous = previousChapter(chapters, finished)?.id ?: return@quietly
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
