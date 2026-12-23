package com.lukwn.lectormanga.data.library

import com.lukwn.lectormanga.data.network.ChapterRef
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.MangaDetail
import com.lukwn.lectormanga.data.network.MetaEntry

// «Juntar capítulos»: a series waits until it has N unread chapters before showing up again.
// Mirror of web/src/features/manga/chapter-batch.ts: change both together.

const val BATCH_META = "lector.batch"
val BATCH_SIZES = listOf(3, 5, 10, 20)

private val SIZE_PATTERN = Regex("\\d{1,2}")

/** A series that has ended will not gather anything else. */
fun hasEnded(status: String?): Boolean =
    status == "COMPLETED" || status == "PUBLISHING_FINISHED" || status == "CANCELLED"

/** Chapters to gather; 0 = off. */
fun batchSize(meta: List<MetaEntry>): Int {
    val value = meta.firstOrNull { it.key == BATCH_META }?.value.orEmpty()
    val size = if (SIZE_PATTERN.matches(value)) value.toInt() else 0
    return if (size >= 2) size else 0
}

/**
 * Still waiting. Only what arrived after the last read is gathered: whoever is halfway through a
 * batch goes on seeing it as always. The last chapters of a series that ends do not wait.
 */
private fun isGathering(
    status: String?,
    unreadCount: Int,
    meta: List<MetaEntry>,
    firstUnread: ChapterRef?,
    lastRead: ChapterRef?,
): Boolean =
    !hasEnded(status) &&
        unreadCount > 0 &&
        unreadCount < batchSize(meta) &&
        firstUnread != null &&
        // Both in seconds.
        (firstUnread.fetchedAt?.toLongOrNull() ?: 0L) > (lastRead?.lastReadAt?.toLongOrNull() ?: 0L)

fun isGathering(manga: MangaCard): Boolean =
    isGathering(manga.status, manga.unreadCount, manga.meta, manga.firstUnreadChapter, manga.lastReadChapter)

fun isGathering(manga: MangaDetail): Boolean =
    isGathering(manga.status, manga.unreadCount, manga.meta, manga.firstUnreadChapter, manga.lastReadChapter)

fun isGathered(manga: MangaCard): Boolean {
    val size = batchSize(manga.meta)
    return size > 0 && manga.unreadCount >= size
}
