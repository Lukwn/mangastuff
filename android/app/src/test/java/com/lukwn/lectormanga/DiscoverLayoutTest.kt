package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.discover.BecauseShelf
import com.lukwn.lectormanga.data.discover.RecommendedItem
import com.lukwn.lectormanga.data.discover.authorsLabel
import com.lukwn.lectormanga.data.discover.genresLabel
import com.lukwn.lectormanga.data.discover.layoutDiscover
import com.lukwn.lectormanga.data.discover.leadReason
import com.lukwn.lectormanga.data.discover.volumesLabel
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.MediaStaff
import com.lukwn.lectormanga.data.network.StaffEdge
import com.lukwn.lectormanga.data.network.StaffName
import com.lukwn.lectormanga.data.network.StaffRef
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The same cases as discover-layout.test.ts. */
class DiscoverLayoutTest {
    private fun media(id: Int, banner: String? = null) = DiscoverMedia(id = id, bannerImage = banner)
    private fun items(vararg ids: Int) = ids.map { RecommendedItem(media(it), emptyList()) }
    private fun all(range: IntRange) = range.map { media(it) }

    @Test
    fun theLeadIsTheFirstOfThreeWithAnIllustration() {
        val forYou = items(1, 2) + RecommendedItem(media(3, "banner"), emptyList()) + items(4, 5, 6, 7, 8)
        val page = layoutDiscover(forYou, emptyList(), emptyList(), emptyList()) { false }
        assertEquals(3, page.lead?.media?.id)
        assertEquals(listOf(1, 2, 4, 5, 6, 7), page.more.map { it.media.id })

        val late = items(1, 2, 3) + RecommendedItem(media(4, "banner"), emptyList())
        assertEquals(1, layoutDiscover(late, emptyList(), emptyList(), emptyList()) { false }.lead?.media?.id)
        assertNull(layoutDiscover(emptyList(), emptyList(), emptyList(), emptyList()) { false }.lead)
    }

    @Test
    fun nothingShowsTwiceAndNothingKnownShows() {
        val page = layoutDiscover(
            items(1, 2, 3),
            listOf(BecauseShelf("A", 9, all(3..12))),
            all(1..30),
            all(1..30),
        ) { it.id == 2 }
        val ids = listOf(page.lead!!.media.id) + page.more.map { it.media.id } +
            page.because.flatMap { shelf -> shelf.items.map { it.id } } +
            page.popular.map { it.id } + page.newReleases.map { it.id }
        assertEquals(ids.size, ids.toSet().size)
        assertEquals(false, 2 in ids)
        assertEquals((4..9).toList(), page.because.single().items.map { it.id })
        assertEquals(10, page.popular.size)
        assertEquals(6, page.newReleases.size)
    }

    @Test
    fun shelvesAreFullRowsAndPopularNeedsThree() {
        fun because(count: Int) = layoutDiscover(
            emptyList(), listOf(BecauseShelf("A", 1, all(1..count))), emptyList(), emptyList(),
        ) { false }.because
        assertEquals(6, because(8).single().items.size)
        assertEquals(3, because(5).single().items.size)
        assertEquals(emptyList<BecauseShelf>(), because(2))
        assertEquals(
            emptyList<DiscoverMedia>(),
            layoutDiscover(emptyList(), emptyList(), all(1..2), emptyList()) { false }.popular,
        )
    }

    @Test
    fun theReasonNamesTwoTitlesOrTheGenres() {
        assertEquals("Para ti, porque lees Vagabond.", leadReason(listOf("Vagabond"), emptyList()).text)
        val two = leadReason(listOf("Vagabond", "Berserk", "Real"), listOf("Acción"))
        assertEquals("Para ti, porque lees Vagabond y Berserk.", two.text)
        assertEquals(listOf("Vagabond", "Berserk"), two.highlights)
        assertEquals(
            "Para ti, por los géneros de tu biblioteca: acción y drama.",
            leadReason(emptyList(), listOf("Acción", "Drama")).text,
        )
    }

    @Test
    fun volumesAreOnlySaidOfAFinishedOne() {
        fun label(status: String?, volumes: Int? = null) =
            volumesLabel(DiscoverMedia(id = 1, status = status, volumes = volumes))
        assertEquals("31 tomos, terminado", label("FINISHED", 31))
        assertEquals("1 tomo, terminado", label("FINISHED", 1))
        assertEquals("Terminado", label("FINISHED"))
        assertEquals("En publicación", label("RELEASING", 4))
        assertEquals("En pausa", label("HIATUS"))
        assertEquals("Cancelado", label("CANCELLED"))
        assertNull(label(null, 3))
    }

    @Test
    fun genresReadAsASentenceAndSayWhereFromWithEveryOrigin() {
        val media = DiscoverMedia(id = 1, genres = listOf("Action", "Adventure", "Drama"), countryOfOrigin = "KR")
        assertEquals("Acción, aventura y drama", genresLabel(media, 3, "KR"))
        assertEquals("Manhwa, acción y aventura", genresLabel(media, 2, "ALL"))
        assertEquals("Acción y aventura", genresLabel(media.copy(countryOfOrigin = "JP"), 2, "ALL"))
        assertNull(genresLabel(DiscoverMedia(id = 2), 2, "ALL"))
    }

    @Test
    fun authorsAreTwoCreatorsAtMost() {
        fun edge(id: Int, role: String, name: String) = StaffEdge(role, StaffRef(id, StaffName(name)))
        val media = DiscoverMedia(
            id = 1,
            staff = MediaStaff(
                listOf(edge(1, "Story", "A"), edge(2, "Art", "B"), edge(3, "Original Creator", "C"), edge(4, "Translator", "D")),
            ),
        )
        assertEquals("A y B", authorsLabel(media))
        assertNull(authorsLabel(DiscoverMedia(id = 2)))
    }
}
