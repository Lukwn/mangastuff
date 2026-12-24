package com.lukwn.lectormanga.data.library

import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.SuwayomiApi
import com.lukwn.lectormanga.data.progress.ProgressRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch

/** Which issue is current, and writing it down when it is opened. */
class IssueRepository(
    private val api: SuwayomiApi,
    private val progress: ProgressRepository,
    private val scope: CoroutineScope,
) {
    enum class Status { NEW, READING, DONE }

    data class Current(val status: Status, val issue: Issue, val previous: IssueRecord?)

    /** The last one known, so that a screen has something to show at once. */
    @Volatile
    var last: Current? = null
        private set

    /** What was opened here: the write may be on its way, or have failed. */
    @Volatile
    private var written: IssueRecord? = null

    private var gathering: Job? = null
    private var gathers = false

    suspend fun current(library: List<MangaCard>): Current? {
        val previous = record()
        val now = System.currentTimeMillis()
        var found: Current? = null
        if (isNewIssueDue(previous, now)) {
            val candidates = issueCandidates(library).map { it.id }
            if (candidates.isNotEmpty()) {
                val chapters = merged(api.unreadChapters(candidates))
                found = composeIssue(library, chapters, previous, now)?.let { Current(Status.NEW, it, previous) }
            }
        }
        if (found == null && previous != null) {
            found = load(previous, library)?.let {
                Current(if (seriesLeft(it).isEmpty()) Status.DONE else Status.READING, it, previous)
            }
        }
        last = found
        return found
    }

    /** The issue being read, for the reader to find its place in; loaded again if the process died. */
    suspend fun opened(): Issue? {
        last?.issue?.takeIf { it.record != null }?.let { return it }
        val record = record() ?: return null
        return load(record, api.libraryMangas())
    }

    /** Writes a new issue down at once; it goes on working if that fails. */
    fun open(current: Current): Current {
        keepGathering()
        if (current.status != Status.NEW) return current
        val record = recordOf(current.issue, current.previous, System.currentTimeMillis())
        written = record
        scope.launch { runCatching { api.setGlobalMeta(ISSUE_META, record.toJson()) } }
        return current.copy(status = Status.READING, issue = current.issue.copy(record = record)).also { last = it }
    }

    /** What has just been read, ahead of the server. */
    fun markRead(chapterIds: Set<Int>) = change { if (it.id in chapterIds) it.copy(isRead = true) else it }

    fun setPageCount(chapterId: Int, pageCount: Int) =
        change { if (it.id == chapterId) it.copy(pageCount = pageCount) else it }

    @Synchronized
    fun clear() {
        last = null
        written = null
        gathering?.cancel()
        gathering = null
        gathers = false
    }

    /**
     * A series skipped one week keeps something unread, and Suwayomi would stop looking for its
     * chapters: it would never gather for another issue. A failure is tried again next time.
     */
    @Synchronized
    private fun keepGathering() {
        if (gathers || gathering?.isActive == true) return
        gathering = scope.launch {
            runCatching {
                if (api.updateExclusions().excludeUnreadChapters == true) api.searchSeriesWithUnread()
                synchronized(this@IssueRepository) {
                    // Cancelled: the account is another one now.
                    ensureActive()
                    gathers = true
                }
            }
        }
    }

    @Synchronized
    private fun change(edit: (Chapter) -> Chapter) {
        val current = last ?: return
        val series = current.issue.series.map { it.copy(chapters = it.chapters.map(edit)) }
        last = current.copy(issue = current.issue.copy(series = series))
    }

    private suspend fun record(): IssueRecord? {
        val stored = parseIssueRecord(api.globalMetas(ISSUE_META).firstOrNull { it.key == ISSUE_META }?.value)
        val own = written ?: return stored
        return if (stored == null || own.openedAt > stored.openedAt) own else stored
    }

    private suspend fun load(record: IssueRecord, library: List<MangaCard>): Issue? {
        val chapters = merged(api.chaptersByIds(record.series.flatMap { it.chapters }))
        return openedIssue(record, library, chapters)
    }

    /** With what has been read here and the server does not know yet. */
    private suspend fun merged(chapters: List<Chapter>): List<Chapter> =
        chapters.groupBy { it.mangaId }.flatMap { (mangaId, own) -> progress.reconcile(mangaId, own) }
}
