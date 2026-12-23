package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.discover.StoryKind
import com.lukwn.lectormanga.data.discover.storyOf
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.RelationEdge
import org.junit.Assert.assertEquals
import org.junit.Test

/** The cases of `story.test.ts`. */
class StoryTest {
    private fun edge(id: Int, relation: String, type: String = "MANGA", format: String = "MANGA", adult: Boolean = false) =
        RelationEdge(relation, DiscoverMedia(id = id, type = type, format = format, isAdult = adult))

    private fun story(vararg edges: RelationEdge, owned: Set<Int> = emptySet()) =
        storyOf(edges.toList()) { it.id in owned }.map { group -> group.kind to group.media.map { it.id } }

    @Test
    fun `prequels, sequels and the main series, in that order`() {
        assertEquals(
            listOf(StoryKind.PREQUEL to listOf(2), StoryKind.SEQUEL to listOf(3, 1), StoryKind.PARENT to listOf(4)),
            story(edge(3, "SEQUEL"), edge(4, "PARENT"), edge(2, "PREQUEL"), edge(1, "SEQUEL"), edge(5, "SIDE_STORY")),
        )
    }

    @Test
    fun `anime, novels and adult works are left out, unless the adult one is owned`() {
        val edges = arrayOf(
            edge(1, "SEQUEL", type = "ANIME"),
            edge(2, "SEQUEL", format = "NOVEL"),
            edge(3, "SEQUEL", adult = true),
            edge(4, "SEQUEL", adult = true),
        )
        assertEquals(listOf(StoryKind.SEQUEL to listOf(4)), story(*edges, owned = setOf(4)))
        assertEquals(emptyList<Any>(), story(*edges))
    }

    @Test
    fun `three of each kind at most`() {
        val edges = (1..5).map { edge(it, "SEQUEL") }.toTypedArray()
        assertEquals(listOf(StoryKind.SEQUEL to listOf(1, 2, 3)), story(*edges))
    }
}
