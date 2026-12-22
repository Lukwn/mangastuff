package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.SourceItem
import com.lukwn.lectormanga.ui.browse.NO_MATCH
import com.lukwn.lectormanga.ui.browse.bestMatches
import com.lukwn.lectormanga.ui.browse.matchShelf
import com.lukwn.lectormanga.ui.browse.sortByRelevance
import com.lukwn.lectormanga.ui.browse.titleKey
import com.lukwn.lectormanga.ui.browse.titleRank
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

/** Same cases as the web's `search-matches.test.ts`. */
class SearchMatchesTest {
    private fun source(id: String) = SourceItem(id = id, name = id, displayName = id, lang = "es")
    private fun manga(id: Int, title: String, inLibrary: Boolean = false) = MangaCard(id, title, inLibrary = inLibrary)
    private fun result(id: String, vararg mangas: MangaCard) = source(id) to mangas.toList()

    @Test
    fun keyIgnoresCaseAccentsPunctuationAndSpacing() {
        listOf("Real PG", "RealPG", "REAL: PG!", " réal - pg ").forEach { assertEquals("realpg", titleKey(it)) }
    }

    @Test
    fun keyKeepsNonLatinTitlesApart() {
        assertEquals(titleKey("나 혼자만 레벨업"), titleKey("나혼자만레벨업"))
        assertNotEquals(titleKey("進撃の巨人"), titleKey("呪術廻戦"))
    }

    @Test
    fun keyKeepsTheSymbolsOfATitleThatHasNothingElse() {
        assertEquals("!!", titleKey("!!"))
        assertNotEquals(titleKey("!!"), titleKey("??"))
    }

    @Test
    fun rankFollowsHowTheWordsOfTheQueryAppear() {
        assertEquals(0, titleRank("REAL!", "real"))
        assertEquals(1, titleRank("Real Kiss", "real"))
        assertEquals(2, titleRank("The Real Face", "real"))
        assertEquals(3, titleRank("Realm Walker", "real"))
        assertEquals(3, titleRank("Solo Leveling", "solo lev"))
        assertEquals(NO_MATCH, titleRank("Unreal", "real"))
    }

    @Test
    fun aWholeWordMatchWantsTheWordsTogether() {
        assertEquals(2, titleRank("The Solo Leveling Story", "solo leveling"))
        assertEquals(3, titleRank("Leveling Solo", "solo leveling"))
    }

    @Test
    fun anApostropheDoesNotSplitAWord() {
        assertEquals(2, titleRank("I Don’t Want This", "dont want"))
        assertEquals(2, titleRank("I Dont Want This", "don't"))
    }

    @Test
    fun aQueryWithoutWordsMatchesNothing() {
        assertEquals(NO_MATCH, titleRank("!!", "!!"))
        assertEquals(NO_MATCH, titleRank("Real", ""))
    }

    @Test
    fun relevanceSortsStably() {
        val mangas = listOf("Unreal", "The Real Face", "Other", "Real", "A Real Man").mapIndexed { i, t -> manga(i, t) }
        assertEquals(
            listOf("Real", "The Real Face", "A Real Man", "Unreal", "Other"),
            sortByRelevance(mangas, "real").map { it.title },
        )
    }

    @Test
    fun theSameTitleAcrossSourcesIsJoined() {
        val matches = bestMatches(
            listOf(result("a", manga(1, "Real PG"), manga(2, "Other")), result("b", manga(3, "REAL: PG!"))),
            "real pg",
        )
        val match = matches.single()
        assertEquals("Real PG", match.title)
        assertEquals(listOf("a" to 1, "b" to 3), match.entries.map { it.source.id to it.manga.id })
        assertEquals(2, match.sourceCount)
    }

    @Test
    fun aRepeatedTitleIsKeptButNotARepeatedManga() {
        val match = bestMatches(listOf(result("a", manga(1, "Real"), manga(2, "Real"), manga(1, "Real"))), "real")[0]
        assertEquals(listOf(1, 2), match.entries.map { it.manga.id })
        assertEquals(1, match.sourceCount)
    }

    @Test
    fun begunWordsAreShownWhenThereIsNothingBetter() {
        val begun = result("a", manga(1, "Realm Walker"))
        assertEquals(listOf("Realm Walker"), bestMatches(listOf(begun), "real").map { it.title })
        assertEquals(
            listOf("The Real Face"),
            bestMatches(listOf(begun, result("b", manga(2, "The Real Face"))), "real").map { it.title },
        )
    }

    @Test
    fun theLibraryOnesComeFirstWithinATitle() {
        val match = bestMatches(listOf(result("a", manga(1, "Real")), result("b", manga(2, "REAL", true))), "real")[0]
        assertEquals(listOf(2, 1), match.entries.map { it.manga.id })
        assertEquals("REAL", match.title)
    }

    @Test
    fun orderIsSimilarityThenSourcesThenAppearance() {
        val matches = bestMatches(
            listOf(
                result("a", manga(1, "The Real Face"), manga(2, "Real Kiss"), manga(3, "Real Man"), manga(4, "Real")),
                result("b", manga(5, "Real Man")),
            ),
            "real",
        )
        assertEquals(listOf("Real", "Real Man", "Real Kiss", "The Real Face"), matches.map { it.title })
    }

    @Test
    fun theShelfHoldsPlaceholdersWhileSourcesArePending() {
        fun shelf(matches: List<String>, pending: Int, waited: Boolean) = matchShelf(matches, pending, waited) { "?" }
        val waiting = List(4) { "?" }
        assertEquals(waiting, shelf(listOf("a"), pending = 1, waited = false))
        assertEquals(waiting, shelf(emptyList(), pending = 1, waited = true))
        assertEquals(listOf("a", "?", "?", "?"), shelf(listOf("a"), pending = 1, waited = true))
        assertEquals(List(12) { "a" }, shelf(List(12) { "a" }, pending = 1, waited = true))
        assertEquals(listOf("a"), shelf(listOf("a"), pending = 0, waited = false))
        assertEquals(emptyList<String>(), shelf(emptyList(), pending = 0, waited = true))
    }

    @Test
    fun theNumberOfTitlesIsLimited() {
        val mangas = Array(20) { manga(it, "Real $it") }
        assertEquals(12, bestMatches(listOf(result("a", *mangas)), "real").size)
    }
}
