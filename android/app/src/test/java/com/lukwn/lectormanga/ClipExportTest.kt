package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.clips.Area
import com.lukwn.lectormanga.data.clips.Clip
import com.lukwn.lectormanga.ui.clips.ClipExport
import java.io.File
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class ClipExportTest {
    @get:Rule
    val folder = TemporaryFolder()

    private fun file(vararg bytes: Int): File =
        folder.newFile().apply { writeBytes(ByteArray(bytes.size) { bytes[it].toByte() }) }

    private fun file(text: String): File = file(*text.map { it.code }.toIntArray())

    @Test
    fun `the format is told by the first bytes`() {
        assertEquals("webp", ClipExport.formatOf(file("RIFF\u0010\u0000\u0000\u0000WEBPVP8 ")).extension)
        assertEquals("image/jpeg", ClipExport.formatOf(file(0xFF, 0xD8, 0xFF, 0xE0)).mimeType)
        assertEquals("png", ClipExport.formatOf(file(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A)).extension)
        for (unknown in listOf(file(), file("RIFF\u0010\u0000\u0000\u0000WAVE"), file("<html>"))) {
            assertThrows(IOException::class.java) { ClipExport.formatOf(unknown) }
        }
    }

    @Test
    fun `the name says the manga, the chapter and the page`() {
        val clip = Clip("a", 1, "Re:Zero / ¿Qué?", 7, "Cap. 1", 2, 10, Area(0f, 0f, 1f, 1f), 100, 200, 0)
        val format = ClipExport.Format("image/webp", "webp")
        assertEquals("Re_Zero _ ¿Qué_ - Cap. 1, página 3.webp", ClipExport.fileName(clip, format))
        assertEquals(
            "Manga - chapter_7, página 3.webp",
            ClipExport.fileName(clip.copy(mangaTitle = " ", chapterName = ""), format),
        )
    }
}
