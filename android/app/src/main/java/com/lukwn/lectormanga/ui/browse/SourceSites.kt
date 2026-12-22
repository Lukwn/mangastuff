package com.lukwn.lectormanga.ui.browse

import com.lukwn.lectormanga.data.network.SourceItem

/** One source per site, and the languages there was a choice of. */
data class SourceSites(val sources: List<SourceItem>, val languages: List<String>)

private fun base(lang: String) = lang.lowercase().substringBefore('-')

/** The first language of [wanted] that is on offer; a regional one also accepts its base. */
fun pickLanguage(offered: List<String>, wanted: List<String>): String? =
    wanted.firstNotNullOfOrNull { lang ->
        offered.find { it.equals(lang, ignoreCase = true) }
            ?: offered.find { it.lowercase() == base(lang) }
            ?: offered.find { base(it) == base(lang) }
    } ?: offered.firstOrNull()

/**
 * An extension may install the same site once per language (MangaDex: 62), and all of them
 * find the same manga: keeps one of each, in the first language of [wanted] that it has.
 * The web does the same in `source-utils.ts`.
 */
fun onePerSite(sources: List<SourceItem>, wanted: List<String>): SourceSites {
    // The icon belongs to the extension: two of them may have sources with the same name.
    val sites = sources.groupBy { it.iconUrl to it.name }.values
    return SourceSites(
        sources = sites.map { site ->
            val lang = pickLanguage(site.map { it.lang }, wanted)
            site.first { it.lang == lang }
        },
        languages = sites.filter { it.size > 1 }.flatten().map { it.lang }.distinct(),
    )
}
