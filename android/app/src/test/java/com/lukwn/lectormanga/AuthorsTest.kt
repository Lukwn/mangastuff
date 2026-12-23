package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.discover.Authors
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.StaffEdge
import com.lukwn.lectormanga.data.network.StaffName
import com.lukwn.lectormanga.data.network.StaffRef
import com.lukwn.lectormanga.data.network.StaffWorkEdge
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AuthorsTest {
    private fun staff(id: Int, name: String, native: String? = null) = StaffRef(id, StaffName(name, native))

    @Test
    fun `only those who make the manga are creators`() {
        listOf("Story & Art", "Story", "Art", "Original Story", "Original Creator", "Illustration", "Character Design")
            .forEach { assertTrue(it, Authors.isCreator(it)) }
        listOf("Translator (English)", "Lettering", "Supervisor", "Assistant", "Art Assistant", null)
            .forEach { assertFalse("$it", Authors.isCreator(it)) }
    }

    @Test
    fun `one per person, in the order given`() {
        val writer = staff(2, "Writer")
        val artist = staff(1, "Artist")
        val edges = listOf(
            StaffEdge("Story", writer),
            StaffEdge("Translator", staff(3, "Other")),
            StaffEdge("Art", artist),
            StaffEdge("Original Creator", writer),
        )
        assertEquals(listOf(writer, artist), Authors.creatorsOf(edges))
    }

    @Test
    fun `the role only says what is not all of it`() {
        assertNull(Authors.roleLabel(listOf("Story & Art")))
        assertNull(Authors.roleLabel(listOf("Story", "Art")))
        assertEquals("Guion", Authors.roleLabel(listOf("Story")))
        assertEquals("Dibujo", Authors.roleLabel(listOf("Illustration")))
        assertEquals("Obra original", Authors.roleLabel(listOf("Original Creator")))
    }

    @Test
    fun `works are joined, and novels and adult ones only count if owned`() {
        val edges = listOf(
            StaffWorkEdge("Story", DiscoverMedia(1)),
            StaffWorkEdge("Art", DiscoverMedia(1)),
            StaffWorkEdge("Story", DiscoverMedia(2, format = "NOVEL")),
            StaffWorkEdge("Art", DiscoverMedia(3, isAdult = true)),
            StaffWorkEdge("Art", DiscoverMedia(4, isAdult = true)),
            StaffWorkEdge("Translator", DiscoverMedia(5)),
        )
        val works = Authors.worksOf(edges) { it.id == 4 }
        assertEquals(listOf(1, 4), works.map { it.media.id })
        assertEquals(listOf(null, "Dibujo"), works.map { it.role })
    }

    @Test
    fun `the tapped name picks the creator, in any order and without accents`() {
        val creators = listOf(staff(1, "Tsugumi Ohba", "大場つぐみ"), staff(2, "Takeshi Obata", "小畑健"))
        assertEquals(1, Authors.indexOfNamed(creators, "OBATA, Takéshi"))
        assertEquals(1, Authors.indexOfNamed(creators, "小畑 健"))
        assertEquals(0, Authors.indexOfNamed(creators, "Nobody"))
        assertEquals(0, Authors.indexOfNamed(creators, null))
    }
}
