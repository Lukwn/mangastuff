package com.lukwn.lectormanga.data.download

import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.storage.SanitizeFilename

data class CbzFileName(val chapterName: String, val chapterId: Int)

/** Matches `.cbz` files found in the download folder with chapters known to the server. */
object DownloadMatcher {
    // "<chapter>_<id>.cbz"; the storage provider may add " (1)" when the name was taken.
    private val fileNameRegex = Regex("""^(.*)_(\d+)(?: \(\d+\))?\.cbz$""", RegexOption.IGNORE_CASE)

    fun parseFileName(fileName: String): CbzFileName? {
        val match = fileNameRegex.matchEntire(fileName) ?: return null
        val id = match.groupValues[2].toIntOrNull() ?: return null
        return CbzFileName(match.groupValues[1], id)
    }

    fun titleMatchesFolder(title: String, folderName: String): Boolean =
        SanitizeFilename.mangaFolderName(title).equals(folderName, ignoreCase = true)

    fun nameMatches(chapter: Chapter, file: CbzFileName): Boolean =
        // The id only matters for blank names; use the file's, which is the original one.
        SanitizeFilename.chapterBaseName(chapter.name, file.chapterId).equals(file.chapterName, ignoreCase = true)

    /**
     * Whether the ids in [files] really are chapters of this manga. Ids belong to one server
     * database: on a rebuilt server the same number may be another manga's chapter.
     */
    fun belongsToManga(title: String, folderName: String, files: List<CbzFileName>, chapters: List<Chapter>): Boolean {
        if (titleMatchesFolder(title, folderName)) return true
        val byId = chapters.associateBy { it.id }
        return files.isNotEmpty() && files.all { file -> byId[file.chapterId]?.let { nameMatches(it, file) } == true }
    }

    /**
     * The chapter a file contains: same id and name, else the only chapter with that name
     * (ids changed), else the same id if [trustIds] (the source renamed the chapter).
     */
    fun matchChapter(file: CbzFileName, chapters: List<Chapter>, trustIds: Boolean): Chapter? {
        val byId = chapters.firstOrNull { it.id == file.chapterId }
        if (byId != null && nameMatches(byId, file)) return byId
        return chapters.filter { nameMatches(it, file) }.singleOrNull() ?: byId?.takeIf { trustIds }
    }
}
