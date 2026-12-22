package com.lukwn.lectormanga.ui.browse

import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.SourceItem
import com.lukwn.lectormanga.ui.common.FormatUtils

/** Rank of a title that has nothing to do with the query. */
const val NO_MATCH = 4

/** Up to this rank the query words are whole words of the title. */
private const val WHOLE_WORDS_RANK = 2

private const val MAX_MATCHES = 12

private const val PLACEHOLDERS_WHILE_WAITING = 4
private const val PLACEHOLDERS_AFTER_MATCHES = 3

private val NOT_ALNUM = Regex("[^\\p{L}\\p{N}]+")
private val APOSTROPHE = Regex("['’]")

/** The same for every spelling of a title: "Real PG", "RealPG" and "REAL: PG!". */
fun titleKey(title: String): String {
    val normalized = FormatUtils.normalizeForSearch(title)
    // A title made only of symbols keeps them, or all of those would share the empty key.
    return normalized.replace(NOT_ALNUM, "").ifEmpty { normalized }
}

private fun words(text: String): List<String> =
    FormatUtils.normalizeForSearch(text)
        .replace(APOSTROPHE, "") // "Don't" is one word, however it is typed.
        .split(NOT_ALNUM)
        .filter { it.isNotEmpty() }

/** How similar a title is to the query: 0 is the same title, [NO_MATCH] the least similar. */
fun titleRank(title: String, query: String): Int {
    val wanted = words(query)
    if (wanted.isEmpty()) return NO_MATCH
    if (titleKey(title) == titleKey(query)) return 0
    val found = words(title)
    fun phraseAt(start: Int) = wanted.indices.all { found.getOrNull(start + it) == wanted[it] }
    return when {
        phraseAt(0) -> 1
        found.indices.any(::phraseAt) -> WHOLE_WORDS_RANK
        wanted.all { word -> found.any { it.startsWith(word) } } -> 3
        else -> NO_MATCH
    }
}

/** Most similar titles first; the rest keep the order of the source. */
fun sortByRelevance(mangas: List<MangaCard>, query: String): List<MangaCard> =
    mangas.sortedBy { titleRank(it.title, query) }

data class MatchEntry(val manga: MangaCard, val source: SourceItem)

/** One title, and where it has been found. */
data class MangaMatch(val key: String, val title: String, val entries: List<MatchEntry>, val sourceCount: Int)

private class Group(var rank: Int) {
    val entries = ArrayList<MatchEntry>()
}

/**
 * The titles that resemble the query, joining the one found in several sources.
 * The web does the same in `search-matches.ts`.
 */
fun bestMatches(results: List<Pair<SourceItem, List<MangaCard>>>, query: String): List<MangaMatch> {
    // Keeps the order of appearance, which breaks the ties of the sort.
    val groups = LinkedHashMap<String, Group>()
    for ((source, mangas) in results) {
        for (manga in mangas) {
            val rank = titleRank(manga.title, query)
            if (rank >= NO_MATCH) continue
            val group = groups.getOrPut(titleKey(manga.title)) { Group(rank) }
            if (group.entries.any { it.manga.id == manga.id }) continue
            group.rank = minOf(group.rank, rank)
            group.entries.add(MatchEntry(manga, source))
        }
    }

    // Words that are only begun count when there is nothing better.
    val hasWholeWords = groups.values.any { it.rank <= WHOLE_WORDS_RANK }

    return groups.entries
        .filter { !hasWholeWords || it.value.rank <= WHOLE_WORDS_RANK }
        .map { (key, group) ->
            val entries = group.entries.sortedByDescending { it.manga.inLibrary }
            group.rank to MangaMatch(key, entries.first().manga.title, entries, entries.distinctBy { it.source.id }.size)
        }
        .sortedWith(compareBy<Pair<Int, MangaMatch>> { it.first }.thenByDescending { it.second.sourceCount })
        .take(MAX_MATCHES)
        .map { it.second }
}

/**
 * What the shelf of best matches shows: only placeholders until [waited], so that most cards appear
 * at once, and some after them while sources are [pending].
 */
fun <T> matchShelf(matches: List<T>, pending: Int, waited: Boolean, placeholder: (Int) -> T): List<T> = when {
    pending == 0 -> matches
    !waited || matches.isEmpty() -> List(PLACEHOLDERS_WHILE_WAITING, placeholder)
    matches.size < MAX_MATCHES -> matches + List(PLACEHOLDERS_AFTER_MATCHES, placeholder)
    else -> matches
}
