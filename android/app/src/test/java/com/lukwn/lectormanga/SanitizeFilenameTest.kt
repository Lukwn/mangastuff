package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.storage.SanitizeFilename
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SanitizeFilenameTest {
    @Test
    fun replacesForbiddenCharactersAndTrailingDots() {
        assertEquals("One Piece_ Ch. 1", SanitizeFilename.sanitize("One Piece: Ch. 1."))
        assertEquals("A_B_C", SanitizeFilename.sanitize("A/B\\C"))
    }

    @Test
    fun handlesBlankAndReservedNames() {
        assertEquals("untitled", SanitizeFilename.sanitize("   ...  "))
        assertEquals("_CON", SanitizeFilename.sanitize("CON"))
    }

    @Test
    fun truncatesLongNames() {
        val longName = "A".repeat(120)
        val result = SanitizeFilename.sanitize(longName, maxLength = 80)
        assertTrue(result.length <= 80)
        assertFalse(result.endsWith("."))
    }

    @Test
    fun chapterCbzNameIncludesIdAndExtension() {
        assertEquals("Cap. 1_ El inicio_42.cbz", SanitizeFilename.chapterCbzName("Cap. 1: El inicio", 42))
    }

    @Test
    fun guessesImageExtensions() {
        assertEquals("png", SanitizeFilename.guessImageExtension("/api/v1/page/0.png?token=abc"))
        assertEquals("jpg", SanitizeFilename.guessImageExtension("/api/v1/page/0.jpeg"))
        assertEquals("webp", SanitizeFilename.guessImageExtension("page_01.webp"))
        assertEquals("jpg", SanitizeFilename.guessImageExtension("/api/v1/page/0"))
    }
}
