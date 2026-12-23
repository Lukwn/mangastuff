package com.lukwn.lectormanga.data.discover

import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.StaffEdge
import com.lukwn.lectormanga.data.network.StaffRef
import com.lukwn.lectormanga.data.network.StaffWorkEdge
import com.lukwn.lectormanga.ui.common.FormatUtils

/** A manga of an author; [role] only says something when they did not do all of it. */
data class AuthorWork(val media: DiscoverMedia, val role: String?)

/** Who counts as an author and what of theirs is shown. Pure; the web has the same rules (keep them in sync). */
object Authors {
    private val CREATOR = Regex("^(story|art|original|illustrat|character design)", RegexOption.IGNORE_CASE)
    private val ASSISTANT = Regex("assist", RegexOption.IGNORE_CASE)
    private val WORDS = Regex("[^\\p{L}\\p{N}]+")

    fun isCreator(role: String?): Boolean =
        role != null && CREATOR.containsMatchIn(role.trim()) && !ASSISTANT.containsMatchIn(role)

    /** The creators of a manga, one per person, in AniList's order. */
    fun creatorsOf(edges: List<StaffEdge>): List<StaffRef> =
        edges.filter { isCreator(it.role) }.map { it.node }.distinctBy { it.id }

    fun roleLabel(roles: List<String>): String? {
        val all = roles.map { it.trim().lowercase() }
        val story = all.any { it.startsWith("story") }
        val art = all.any { it.startsWith("art") || it.startsWith("illustrat") || it.startsWith("story & art") }
        return when {
            story && art -> null
            story -> "Guion"
            art -> "Dibujo"
            all.any { it.startsWith("original") } -> "Obra original"
            else -> null
        }
    }

    /** One entry per manga. Novels and adult ones only if they are already in the library. */
    fun worksOf(edges: List<StaffWorkEdge>, inLibrary: (DiscoverMedia) -> Boolean): List<AuthorWork> =
        edges.filter { isCreator(it.staffRole) }
            .groupBy { it.node.id }
            .values
            .mapNotNull { same ->
                val media = same.first().node
                if ((media.format == "NOVEL" || media.isAdult == true) && !inLibrary(media)) return@mapNotNull null
                AuthorWork(media, roleLabel(same.mapNotNull { it.staffRole }))
            }

    /**
     * Which of [creators] the tapped author line names, in any word order and without accents;
     * the first one if none does.
     */
    fun indexOfNamed(creators: List<StaffRef>, text: String?): Int {
        if (text.isNullOrBlank()) return 0
        val words = words(text).toSet()
        val joined = FormatUtils.normalizeForSearch(text).replace(WORDS, "")
        return creators.indexOfFirst { creator ->
            val full = words(creator.name.full.orEmpty())
            val native = FormatUtils.normalizeForSearch(creator.name.native.orEmpty()).replace(WORDS, "")
            (full.isNotEmpty() && words.containsAll(full)) || (native.isNotEmpty() && native in joined)
        }.coerceAtLeast(0)
    }

    private fun words(text: String) = FormatUtils.normalizeForSearch(text).split(WORDS).filter { it.isNotEmpty() }
}
