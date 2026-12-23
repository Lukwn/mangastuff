package com.lukwn.lectormanga.data.covers

import com.lukwn.lectormanga.data.network.ChapterManga
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.MangaDetail
import com.lukwn.lectormanga.data.network.MetaEntry

// Mirror of web/src/lib/own-cover.ts: change both together.

/** Manga meta naming the uploaded cover this account uses instead of the source's ('' = none). */
const val OWN_COVER_META = "lector.cover"

private val UUID_PATTERN = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", RegexOption.IGNORE_CASE)

/** Id of the own cover, or '' without one. */
fun ownCoverId(meta: List<MetaEntry>): String {
    val value = meta.firstOrNull { it.key == OWN_COVER_META }?.value.orEmpty()
    return if (UUID_PATTERN.matches(value)) value else ""
}

fun ownCoverPath(id: String): String = "/api/clips/covers/$id"

fun ownCover(meta: List<MetaEntry>): String? = ownCoverId(meta).takeIf { it.isNotEmpty() }?.let(::ownCoverPath)

/** The cover this account sees for a manga: a path or url for `SuwayomiApi.resolveUrl`. */
fun coverOf(thumbnailUrl: String?, meta: List<MetaEntry>): String? = ownCover(meta) ?: thumbnailUrl

val MangaCard.cover: String? get() = coverOf(thumbnailUrl, meta)
val MangaDetail.cover: String? get() = coverOf(thumbnailUrl, meta)
val ChapterManga.cover: String? get() = coverOf(thumbnailUrl, meta)
