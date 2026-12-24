package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.discover.BecauseShelf
import com.lukwn.lectormanga.data.discover.DiscoverGenres
import com.lukwn.lectormanga.data.discover.LibraryEntry
import com.lukwn.lectormanga.data.discover.LibraryIndex
import com.lukwn.lectormanga.data.discover.MediaRecommendation
import com.lukwn.lectormanga.data.discover.RankedRecommendation
import com.lukwn.lectormanga.data.discover.Recommender
import com.lukwn.lectormanga.data.discover.Seed
import com.lukwn.lectormanga.data.discover.StoredId
import com.lukwn.lectormanga.data.network.AniListTitle
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.MetaEntry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same cases as the web (recommender.test.ts). */
class RecommenderTest {
    private val day = 86_400L
    private val now = 20_000L * day

    private fun entry(id: Int, daysAgo: Long?, chapter: Double = 50.0) = LibraryEntry(
        id = id,
        title = "Manga $id",
        inLibraryAt = now - 10 * day,
        lastReadAt = daysAgo?.let { now - it * day } ?: 0L,
        lastChapterNumber = chapter,
    )

    private fun media(id: Int, romaji: String = "Media $id", synonyms: List<String> = emptyList()) =
        DiscoverMedia(id = id, title = AniListTitle(romaji = romaji), synonyms = synonyms)

    @Test
    fun whatIsBeingReadNowGoesBeforeOldDroppedAndUnreadMangas() {
        val seeds = Recommender.pickSeeds(listOf(entry(1, null), entry(2, 60, 2.0), entry(3, 200), entry(4, 1)), now)
        assertEquals(listOf(4, 3, 2, 1), seeds.map { it.entry.id })
    }

    @Test
    fun aMangaReadFarInCountsMoreThanOneJustStarted() {
        assertEquals(2, Recommender.pickSeeds(listOf(entry(1, 1, 1.0), entry(2, 1, 80.0)), now, 1).single().entry.id)
    }

    @Test
    fun titlesMatchDespiteCaseAccentsPunctuationAndWhatSourcesAdd() {
        assertEquals(1.0, Recommender.titleSimilarity("SOLO LEVELING (Official) [ES]", "Solo Leveling"), 0.0)
        assertEquals(1.0, Recommender.titleSimilarity("I'm the Max-Level Newbie", "I’m the Max Level Newbie"), 0.0)
        assertEquals(0.9, Recommender.titleSimilarity("Frieren", "Frieren: Beyond Journey's End"), 0.0)
        assertTrue(Recommender.titleSimilarity("Omniscient Reader", "Omniscient Readers") > 0.85)
    }

    @Test
    fun similarTitlesOfOtherMangasDoNotMatch() {
        assertTrue(Recommender.titleSimilarity("Monster", "Monster Musume") < 0.85)
        assertTrue(Recommender.titleSimilarity("Tower of God", "The God of High School") < 0.85)
    }

    @Test
    fun theExactTitleWinsAndNothingIsBetterThanAWrongMatch() {
        val gaiden = media(1, "Naruto: Gaiden")
        val exact = media(2, "NARUTO")
        val synonym = media(3, synonyms = listOf("El comienzo tras el final"))
        assertEquals(2, Recommender.bestTitleMatch("Naruto", listOf(gaiden, exact)))
        assertEquals(3, Recommender.bestTitleMatch("El Comienzo Tras el Final", listOf(exact, synonym)))
        assertNull(Recommender.bestTitleMatch("Something else", listOf(gaiden, exact, synonym)))
        val obscure = media(4, "Monster").copy(popularity = 452)
        val famous = media(5, "MONSTER").copy(popularity = 110_498)
        assertEquals(5, Recommender.bestTitleMatch("Monster", listOf(obscure, famous)))
    }

    @Test
    fun whatSeveralMangasAgreeOnBeatsManyVotesFromOne() {
        val seeds = listOf(Seed(1, "A", 1.0), Seed(2, "B", 0.8))
        val ranked = Recommender.rank(
            seeds,
            mapOf(
                1 to listOf(MediaRecommendation(10, 900), MediaRecommendation(11, 200)),
                2 to listOf(MediaRecommendation(11, 50), MediaRecommendation(1, 80), MediaRecommendation(12, -3)),
            ),
        )
        assertEquals(listOf(11, 10), ranked.map { it.id })
        assertEquals(setOf("A", "B"), ranked.first().reasons.toSet())
    }

    @Test
    fun shelvesNeverRepeatAMangaAndFillTheGapOfAHiddenOne() {
        val ranked = List(30) { RankedRecommendation(100 + it, 30.0 - it, listOf("A")) }
        val all = ranked.associate { it.id to media(it.id) }
        val shelves = Recommender.buildShelves(ranked, listOf(Seed(1, "A", 1.0)), all) { it.id != 100 }
        assertEquals(7, shelves.forYou.size)
        assertEquals(101, shelves.forYou.first().media.id)
        val ids = shelves.forYou.map { it.media.id } + shelves.because.single().items.map { it.id }
        assertEquals(ids.size, ids.toSet().size)
        assertEquals(1, shelves.because.single().mediaId)
        assertEquals(6, shelves.because.single().items.size)
    }

    @Test
    fun aShelfNeedsThreeBesidesForYou() {
        fun shelves(count: Int): List<BecauseShelf> {
            val ranked = List(count) { RankedRecommendation(100 + it, 30.0 - it, listOf("A")) }
            val all = ranked.associate { it.id to media(it.id) }
            return Recommender.buildShelves(ranked, listOf(Seed(1, "A", 1.0)), all) { true }.because
        }
        assertTrue(shelves(9).isEmpty())
        assertEquals(3, shelves(10).single().items.size)
    }

    @Test
    fun theMatchIsRememberedAndForAMonthThatThereIsNone() {
        assertEquals(StoredId.Found(105398), Recommender.decodeAniListId(Recommender.encodeAniListId(105398, now), now))
        val none = Recommender.encodeAniListId(null, now)
        assertEquals(StoredId.NotOnAniList, Recommender.decodeAniListId(none, now + 29 * day))
        assertEquals(StoredId.Unknown, Recommender.decodeAniListId(none, now + 31 * day))
        assertEquals(StoredId.Unknown, Recommender.decodeAniListId(null, now))
        assertEquals(StoredId.Unknown, Recommender.decodeAniListId("garbage", now))
        // Written by the web.
        assertEquals("none:20000", none)
    }

    @Test
    fun reasonsNameAtMostTwoMangas() {
        assertEquals("Por A", Recommender.reasonLabel(listOf("A")))
        assertEquals("Por A y B", Recommender.reasonLabel(listOf("A", "B")))
        assertEquals("Por A, B y 2 más", Recommender.reasonLabel(listOf("A", "B", "C", "D")))
    }

    @Test
    fun ownedMangasAreFoundByTitleOrByAniListId() {
        val library = LibraryIndex(
            listOf(
                MangaCard(id = 1, title = "Solo Leveling"),
                MangaCard(id = 2, title = "Na Honjaman", meta = listOf(MetaEntry(Recommender.ANILIST_ID_META, "7"))),
            ),
            now,
        )
        assertTrue(media(5, "solo leveling") in library)
        assertTrue(media(7, "Only I Level Up") in library)
        assertFalse(media(8, "Another") in library)
    }

    /** Regression: raw genres were sent to AniList, which ignores the ones it does not know. */
    @Test
    fun libraryGenresAreTranslatedToAniListNames() {
        val mangas = listOf(
            MangaCard(id = 1, title = "a", genre = listOf("Acción", "Manhwa", "Fantasía")),
            MangaCard(id = 2, title = "b", genre = listOf("Action", "Webtoon")),
        )
        assertEquals(listOf("Action", "Fantasy"), DiscoverGenres.top(mangas, 3))
    }
}
