package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.download.CbzFileName
import com.lukwn.lectormanga.data.download.DownloadMatcher
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.storage.SanitizeFilename
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DownloadMatcherTest {
    private fun chapter(id: Int, name: String) = Chapter(id = id, mangaId = 1, name = name)

    @Test
    fun parsesTheNamesTheAppWrites() {
        for ((name, id) in listOf("Cap. 1: El inicio" to 42, "Vol_2 Ch_3" to 7, "" to 9)) {
            val file = DownloadMatcher.parseFileName(SanitizeFilename.chapterCbzName(name, id))!!
            assertEquals(id, file.chapterId)
            assertTrue(DownloadMatcher.nameMatches(chapter(id, name), file))
        }
        assertEquals(CbzFileName("Cap. 1", 42), DownloadMatcher.parseFileName("Cap. 1_42 (1).cbz"))
    }

    @Test
    fun ignoresFilesFromElsewhere() {
        assertNull(DownloadMatcher.parseFileName("One Piece v01.cbz"))
        assertNull(DownloadMatcher.parseFileName("Cap. 1_42.zip"))
        assertNull(DownloadMatcher.parseFileName("Cap. 1_99999999999.cbz"))
    }

    @Test
    fun foldersMatchTheSanitizedTitle() {
        assertTrue(DownloadMatcher.titleMatchesFolder("Re:Zero?", "Re_Zero_"))
        assertFalse(DownloadMatcher.titleMatchesFolder("Re:Zero", "One Piece"))
    }

    @Test
    fun idsOfAnotherMangaAreRejected() {
        val files = listOf(CbzFileName("Cap. 1", 10), CbzFileName("Cap. 2", 11))
        val other = listOf(chapter(10, "Prologue"), chapter(11, "Cap. 2"))
        assertFalse(DownloadMatcher.belongsToManga("Other", "One Piece", files, other))
        // The source changed the title, but every chapter is the expected one.
        val same = listOf(chapter(10, "Cap. 1"), chapter(11, "Cap. 2"))
        assertTrue(DownloadMatcher.belongsToManga("ONE PIECE (Color)", "One Piece", files, same))
    }

    @Test
    fun prefersNameOverIdWhenTheyDisagree() {
        val chapters = listOf(chapter(10, "Cap. 2"), chapter(11, "Cap. 1"), chapter(12, "Cap. 3"))
        assertEquals(11, DownloadMatcher.matchChapter(CbzFileName("Cap. 1", 10), chapters, trustIds = true)?.id)
    }

    @Test
    fun acceptsARenamedChapterOnlyIfIdsAreTrusted() {
        val chapters = listOf(chapter(10, "Cap. 1 - Nuevo nombre"))
        val file = CbzFileName("Cap. 1", 10)
        assertEquals(10, DownloadMatcher.matchChapter(file, chapters, trustIds = true)?.id)
        assertNull(DownloadMatcher.matchChapter(file, chapters, trustIds = false))
    }

    @Test
    fun ambiguousNamesAreNotGuessed() {
        val chapters = listOf(chapter(1, "Cap. 1"), chapter(2, "Cap. 1"))
        assertNull(DownloadMatcher.matchChapter(CbzFileName("Cap. 1", 99), chapters, trustIds = true))
    }
}
