package com.lukwn.lectormanga.data.notify

import com.lukwn.lectormanga.data.network.ChapterManga
import com.lukwn.lectormanga.data.network.SuwayomiApi
import com.lukwn.lectormanga.data.prefs.AppPrefs

data class MangaNews(
    val manga: ChapterManga,
    /** Last one first. */
    val chapterNames: List<String>,
)

/** Asks the server what it has found since the last time. The server looks for chapters by itself. */
class NewChaptersChecker(
    private val api: SuwayomiApi,
    private val prefs: AppPrefs,
    private val nowSeconds: () -> Long = { System.currentTimeMillis() / 1000L },
) {
    /** The first time only sets the starting point: nothing before it is news. */
    suspend fun check(): List<MangaNews> {
        val since = prefs.newChaptersSince
        if (since == 0L) {
            // The server's own time when possible: the clocks may differ.
            val latest = api.newChapters(0L, 1).firstOrNull()?.fetchedAt?.toLongOrNull()
            prefs.newChaptersSince = latest ?: nowSeconds()
            return emptyList()
        }
        val chapters = api.newChapters(since, MAX_CHAPTERS)
        prefs.newChaptersSince = maxOf(since, chapters.maxOfOrNull { it.fetchedAt?.toLongOrNull() ?: 0L } ?: 0L)
        return chapters
            // Just added to the library: every chapter is "new", but the user knows.
            .filter { (it.manga.inLibraryAt?.toLongOrNull() ?: 0L) <= since }
            .groupBy { it.manga.id }
            .values
            .map { group -> MangaNews(group.first().manga, group.map { it.name }) }
    }

    private companion object {
        const val MAX_CHAPTERS = 200
    }
}
