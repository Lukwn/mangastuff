package com.lukwn.lectormanga.ui.common

import com.lukwn.lectormanga.data.network.NumberedChapter

// The same chapter published by several scanlation groups.
// The web has the same rule in features/manga/chapter-copies.ts: change both.

private val NumberedChapter.group: String get() = scanlator?.trim().orEmpty()

/**
 * Same number, different group. The same group with the same number is a part of the chapter,
 * and without a group there is no telling: losing content is worse than a repeat.
 */
fun isCopy(a: NumberedChapter, b: NumberedChapter): Boolean {
    if (a.chapterNumber < 0 || a.chapterNumber != b.chapterNumber) return false
    return a.group.isNotEmpty() && b.group.isNotEmpty() && a.group != b.group
}

private fun <T : NumberedChapter> inReadingOrder(chapters: List<T>): List<T> = chapters.sortedBy { it.sourceOrder }

/** First chapter of [ahead] (nearest first) that is not the current one again. */
private fun <T : NumberedChapter> step(ahead: List<T>, current: NumberedChapter): T? {
    val start = ahead.indexOfFirst { !isCopy(it, current) }
    if (start < 0) return null
    val first = ahead[start]
    // Among its copies (and its parts), stay with the group being read.
    for (i in start..ahead.lastIndex) {
        val chapter = ahead[i]
        val part = chapter.chapterNumber == first.chapterNumber && chapter.group == first.group
        if (i != start && !part && !isCopy(chapter, first)) break
        if (chapter.group == current.group) return chapter
    }
    return first
}

fun <T : NumberedChapter> nextChapter(chapters: List<T>, current: NumberedChapter): T? =
    step(inReadingOrder(chapters).filter { it.sourceOrder > current.sourceOrder }, current)

fun <T : NumberedChapter> previousChapter(chapters: List<T>, current: NumberedChapter): T? =
    step(inReadingOrder(chapters).filter { it.sourceOrder < current.sourceOrder }.asReversed(), current)

/** Copies next to the current chapter: a number that comes back later (a new season) is not one. */
fun <T : NumberedChapter> copiesOf(chapters: List<T>, currentId: Int): List<T> {
    val sorted = inReadingOrder(chapters)
    val at = sorted.indexOfFirst { it.id == currentId }
    if (at < 0) return emptyList()
    val own = sorted[at]
    var start = at
    var end = at
    while (start > 0 && sorted[start - 1].chapterNumber == own.chapterNumber) start--
    while (end < sorted.lastIndex && sorted[end + 1].chapterNumber == own.chapterNumber) end++
    return sorted.subList(start, end + 1).filter { isCopy(it, own) }
}

/** Unread chapters besides the current one, counting each only once. */
fun unreadLeft(chapters: List<NumberedChapter>, currentId: Int): Int {
    val skipped = copiesOf(chapters, currentId).mapTo(hashSetOf(currentId)) { it.id }
    var left = 0
    var number: Double? = null
    var counted: NumberedChapter? = null
    for (chapter in inReadingOrder(chapters)) {
        if (chapter.chapterNumber != number) counted = null
        number = chapter.chapterNumber
        val last = counted
        if (chapter.isRead || chapter.id in skipped || (last != null && isCopy(chapter, last))) continue
        counted = chapter
        left++
    }
    return left
}
