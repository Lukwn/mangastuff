package com.lukwn.lectormanga.ui.manga

import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.network.ServerDownload
import com.lukwn.lectormanga.data.network.SuwayomiApi
import kotlinx.coroutines.CancellationException
import kotlin.math.roundToInt

/** Decisions about the chapters the server downloads, apart from the screen. */

/** What a row says about the server. */
internal sealed interface ServerMark {
    data object Downloaded : ServerMark
    data object Queued : ServerMark
    data class Downloading(val percent: Int) : ServerMark
    data object Failed : ServerMark
}

internal val ServerDownload.isActive: Boolean get() = state == "QUEUED" || state == "DOWNLOADING"

internal fun serverMark(download: ServerDownload?, isDownloaded: Boolean): ServerMark? = when (download?.state) {
    "QUEUED" -> ServerMark.Queued
    "DOWNLOADING" -> ServerMark.Downloading((download.progress.coerceIn(0f, 1f) * 100).roundToInt())
    "ERROR" -> ServerMark.Failed
    "FINISHED" -> ServerMark.Downloaded
    else -> ServerMark.Downloaded.takeIf { isDownloaded }
}

/** The ones neither on the server nor on their way; a failed one is asked for again. */
internal fun chaptersToAskFor(chapters: List<Chapter>, queue: Map<Int, ServerDownload>): List<Chapter> =
    chapters.filter {
        val download = queue[it.id]
        !it.isDownloaded && download?.isActive != true && download?.state != "FINISHED"
    }

internal fun keepPolling(queue: Map<Int, ServerDownload>): Boolean = queue.values.any { it.isActive }

/** Whether the chapter list is out of date: something is no longer in the queue. */
internal fun hasLeftQueue(before: Map<Int, ServerDownload>, after: Map<Int, ServerDownload>): Boolean =
    before.keys.any { it !in after }

internal data class ServerRequest(
    /** How many of the chapters are queued or downloaded; 0 means it failed. */
    val accepted: Int,
    /** Null when the server could not be asked again. */
    val chapters: List<Chapter>?,
    val error: Throwable?,
)

/**
 * The server may answer the request with a timeout although it queued the chapters, so what
 * happened is asked afterwards: the queue first, or one finishing in between would be in neither.
 */
internal suspend fun requestServerDownload(
    api: SuwayomiApi,
    ids: List<Int>,
    loadChapters: suspend () -> List<Chapter>,
): ServerRequest {
    val sent = attempt { api.enqueueServerDownloads(ids) }
    val queue = attempt { api.serverDownloads() }.getOrNull()
    val chapters = attempt { loadChapters() }.getOrNull()
    val failed = sent.isFailure
    if (queue == null && chapters == null) {
        return ServerRequest(if (failed) 0 else ids.size, null, sent.exceptionOrNull())
    }
    // After a failed request, an entry in error is the old failure, not a new attempt.
    val queued = (queue ?: sent.getOrNull()).orEmpty()
        .filter { !failed || it.state != "ERROR" }
        .mapTo(HashSet()) { it.chapter.id }
    chapters?.forEach { if (it.isDownloaded) queued += it.id }
    return ServerRequest(ids.count { it in queued }, chapters, sent.exceptionOrNull())
}

private suspend fun <T> attempt(block: suspend () -> T): Result<T> = try {
    Result.success(block())
} catch (e: CancellationException) {
    throw e
} catch (e: Exception) {
    Result.failure(e)
}
