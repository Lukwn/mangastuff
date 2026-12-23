package com.lukwn.lectormanga.ui.home

import com.lukwn.lectormanga.data.library.isGathered
import com.lukwn.lectormanga.data.library.isGathering
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.ui.common.ChapterLabel
import com.lukwn.lectormanga.ui.common.FormatUtils

/** «Nuevo»: the library mangas whose latest chapter is unread, newest first; as the web's `news.tsx`. */
data class HomeNews(val items: List<Item>, val summary: String) {
    data class Item(val manga: MangaCard, val number: String, val whenText: String)

    companion object {
        private const val MAX_ITEMS = 6
        private const val WEEK_MS = 7 * 86_400_000L

        fun of(library: List<MangaCard>, now: Long): HomeNews? {
            val recent = library
                .filter { it.unreadCount > 0 && it.uploadedAt() > 0 && !isGathering(it) }
                .sortedByDescending { it.uploadedAt() }
                .take(MAX_ITEMS)
            if (recent.isEmpty()) return null
            val items = recent.map { manga ->
                Item(
                    manga = manga,
                    number = manga.latestUploadedChapter?.let { ChapterLabel.number(it.chapterNumber) } ?: "—",
                    whenText = if (isGathered(manga)) {
                        "${manga.unreadCount} capítulos listos"
                    } else {
                        FormatUtils.relativeDay(manga.uploadedAt(), now)
                    },
                )
            }
            return HomeNews(items, summary(recent, now))
        }

        private fun summary(recent: List<MangaCard>, now: Long): String {
            val thisWeek = recent.count { now - it.uploadedAt() < WEEK_MS }
            val upToDate = recent.count { it.unreadCount == 1 }
            val week = when (thisWeek) {
                0 -> "Esta semana no ha salido nada. Esto es lo último."
                1 -> "Un capítulo esta semana."
                else -> "$thisWeek mangas con capítulo esta semana."
            }
            return week + when (upToDate) {
                0 -> ""
                1 -> " Uno te pone al día."
                else -> " $upToDate te ponen al día."
            }
        }

        /** In milliseconds, unlike the other timestamps. */
        private fun MangaCard.uploadedAt(): Long = latestUploadedChapter?.uploadDate?.toLongOrNull() ?: 0L
    }
}
