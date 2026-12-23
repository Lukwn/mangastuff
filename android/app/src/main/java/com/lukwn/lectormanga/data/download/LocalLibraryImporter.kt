package com.lukwn.lectormanga.data.download

import com.lukwn.lectormanga.data.covers.ownCoverId
import com.lukwn.lectormanga.data.db.AppDatabase
import com.lukwn.lectormanga.data.db.LocalChapterEntity
import com.lukwn.lectormanga.data.db.LocalMangaEntity
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.SuwayomiApi
import com.lukwn.lectormanga.data.prefs.AppPrefs
import com.lukwn.lectormanga.data.progress.ProgressRepository
import com.lukwn.lectormanga.data.storage.CbzManga
import com.lukwn.lectormanga.data.storage.CbzMetadata
import com.lukwn.lectormanga.data.storage.CoverStore
import com.lukwn.lectormanga.data.storage.DownloadedFile
import com.lukwn.lectormanga.data.storage.DownloadedFolder
import com.lukwn.lectormanga.data.storage.SafStorageManager
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

data class ImportResult(
    /** Chapters added to the local library. */
    val imported: Int = 0,
    /** Files without embedded metadata, found while the server was unreachable. */
    val needServer: Int = 0,
    /** Incomplete files, or files that match nothing on the server. */
    val unrecognized: Int = 0,
) {
    operator fun plus(other: ImportResult) = ImportResult(
        imported + other.imported,
        needServer + other.needServer,
        unrecognized + other.unrecognized,
    )
}

/**
 * Rebuilds the local library from the `.cbz` files in the download folder. Room is wiped
 * when the app is uninstalled but the files stay, so after reinstalling they have to be
 * recognised again: through the server when it is reachable (which also brings the reading
 * progress), or through the metadata embedded in the file.
 */
class LocalLibraryImporter(
    private val db: AppDatabase,
    private val storage: SafStorageManager,
    private val api: SuwayomiApi,
    private val progress: ProgressRepository,
    private val covers: CoverStore,
    private val prefs: AppPrefs,
    private val scope: CoroutineScope,
) {
    private val mutex = Mutex()
    private val _running = MutableStateFlow(false)
    val running: StateFlow<Boolean> = _running.asStateFlow()

    /** Scans in the application scope, so leaving the screen does not interrupt it. */
    fun start(onFinished: (Result<ImportResult>) -> Unit = {}): Job = scope.launch {
        val result = runCatching { scan() }
        withContext(Dispatchers.Main) { onFinished(result) }
    }

    /** Whether the selected folder has never been fully scanned (e.g. after reinstalling). */
    fun needsFirstScan(): Boolean =
        prefs.importedTreeUri != prefs.downloadTreeUri && storage.hasValidDownloadFolder()

    suspend fun scan(): ImportResult = mutex.withLock {
        _running.value = true
        try {
            withContext(Dispatchers.IO) { scanFolders() }
        } finally {
            _running.value = false
        }
    }

    private class ScannedFile(
        val file: DownloadedFile,
        val name: CbzFileName,
        val pageCount: Int,
        val metadata: CbzMetadata?,
    )

    /** Shared by all folders of one scan: stop asking the server after the first failure. */
    private inner class ServerSession {
        var online: Boolean = !prefs.offlineMode && prefs.serverUrl.isNotBlank()
            private set
        private var library: List<MangaCard>? = null

        suspend fun <T> ask(block: suspend () -> T): T? {
            if (!online) return null
            return try {
                block()
            } catch (ce: CancellationException) {
                throw ce
            } catch (_: Throwable) {
                online = false
                null
            }
        }

        suspend fun libraryMangas(): List<MangaCard> {
            library?.let { return it }
            val mangas = ask { api.libraryMangas() }.orEmpty()
            library = mangas
            return mangas
        }
    }

    private suspend fun scanFolders(): ImportResult {
        val treeUri = prefs.downloadTreeUri
        val folders = storage.listDownloads()
        val known = db.localLibraryDao().getAllChapters()
        val knownUris = known.mapTo(HashSet()) { it.cbzUri }
        // Chapters whose file is gone can be linked again to another copy.
        val knownIds = known.filter { storage.exists(it.cbzUri) }.mapTo(HashSet()) { it.id }
        val server = ServerSession()

        var total = ImportResult()
        for (folder in folders) {
            val downloading = db.downloadDao().getActiveChapterIds().toHashSet()
            var damaged = 0
            val files = folder.files.mapNotNull { file ->
                if (file.uri in knownUris) return@mapNotNull null
                val name = DownloadMatcher.parseFileName(file.name) ?: return@mapNotNull null
                if (name.chapterId in knownIds || name.chapterId in downloading) return@mapNotNull null
                readFile(file, name).also { if (it == null) damaged++ }
            }
            total += ImportResult(unrecognized = damaged)
            if (files.isNotEmpty()) total += importFolder(folder, files, server)
        }
        if (total.needServer == 0) prefs.importedTreeUri = treeUri
        return total
    }

    private fun readFile(file: DownloadedFile, name: CbzFileName): ScannedFile? = runCatching {
        storage.openSeekableZip(file.uri).use { zip ->
            val pages = zip.pages.size
            // No central directory means an interrupted download.
            if (pages == 0) return@runCatching null
            ScannedFile(file, name, pages, zip.readEntry(CbzMetadata.ENTRY_NAME)?.let(CbzMetadata::decode))
        }
    }.getOrNull()

    private suspend fun importFolder(
        folder: DownloadedFolder,
        files: List<ScannedFile>,
        server: ServerSession,
    ): ImportResult {
        val remaining = files.toMutableList()

        suspend fun importMatches(mangaId: Int, trustIds: Boolean, candidates: List<ScannedFile>) {
            val manga = server.ask { api.manga(mangaId) } ?: return
            val chapters = server.ask { progress.chapters(mangaId) } ?: return
            val confirmedByMetadata = candidates.any {
                it.metadata?.manga?.id == mangaId && it.metadata?.manga?.title == manga.title
            }
            if (!confirmedByMetadata &&
                !DownloadMatcher.belongsToManga(manga.title, folder.name, candidates.map { it.name }, chapters)
            ) {
                return
            }
            val matches = candidates.mapNotNull { file ->
                DownloadMatcher.matchChapter(file.name, chapters, trustIds)?.let { file to it }
            }
            if (matches.isEmpty()) return
            saveManga(CbzManga.from(manga), ownCoverId(manga.meta))
            for ((file, chapter) in matches) {
                saveChapter(file, chapter)
                remaining.remove(file)
            }
        }

        // 1. By chapter id. Two mangas with the same title share a folder, hence the grouping.
        val byId = server.ask { api.chaptersByIds(files.map { it.name.chapterId }) }.orEmpty().associateBy { it.id }
        files.filter { it.name.chapterId in byId }
            .groupBy { byId.getValue(it.name.chapterId).mangaId }
            .forEach { (mangaId, group) -> importMatches(mangaId, trustIds = true, candidates = group) }

        // 2. By title and chapter name, when the server was rebuilt and its ids changed.
        if (remaining.isNotEmpty()) {
            server.libraryMangas()
                .filter { DownloadMatcher.titleMatchesFolder(it.title, folder.name) }
                .singleOrNull()
                ?.let { importMatches(it.id, trustIds = false, candidates = remaining.toList()) }
        }

        // 3. What the file says about itself, unless its id is now a different chapter.
        for (file in remaining.toList()) {
            val metadata = file.metadata ?: continue
            if (metadata.chapter.id in byId) continue
            // The file does not say which cover the account uses: what is saved stays.
            saveManga(metadata.manga, ownCoverId = null)
            saveChapter(file, metadata.toChapter())
            remaining.remove(file)
        }

        val imported = files.size - remaining.size
        return if (server.online) {
            ImportResult(imported = imported, unrecognized = remaining.size)
        } else {
            ImportResult(imported = imported, needServer = remaining.size)
        }
    }

    private suspend fun saveManga(manga: CbzManga, ownCoverId: String?) {
        covers.save(manga.toEntity(null), manga.thumbnailUrl, ownCoverId)
    }

    private suspend fun saveChapter(scanned: ScannedFile, chapter: Chapter) {
        db.localLibraryDao().upsertChapter(
            LocalChapterEntity(
                id = chapter.id,
                mangaId = chapter.mangaId,
                name = chapter.name,
                chapterNumber = chapter.chapterNumber,
                sourceOrder = chapter.sourceOrder,
                scanlator = chapter.scanlator,
                uploadDateMs = chapter.uploadDate?.toLongOrNull() ?: 0L,
                pageCount = scanned.pageCount,
                cbzUri = scanned.file.uri,
                cbzFileName = scanned.file.name,
                cbzSizeBytes = scanned.file.sizeBytes,
                downloadedAt = scanned.file.lastModifiedMs.takeIf { it > 0L } ?: System.currentTimeMillis(),
                lastPageRead = chapter.lastPageRead,
                isRead = chapter.isRead,
                isBookmarked = chapter.isBookmarked,
            ),
        )
    }

    private fun CbzMetadata.toChapter() = Chapter(
        id = chapter.id,
        mangaId = manga.id,
        name = chapter.name,
        chapterNumber = chapter.chapterNumber,
        sourceOrder = chapter.sourceOrder,
        scanlator = chapter.scanlator,
        uploadDate = chapter.uploadDateMs.toString(),
    )
}

fun CbzManga.toEntity(coverLocalPath: String?) = LocalMangaEntity(
    id = id,
    title = title,
    thumbnailUrl = thumbnailUrl,
    coverLocalPath = coverLocalPath,
    sourceId = sourceId,
    sourceName = sourceName,
    author = author,
    artist = artist,
    status = status,
    description = description,
    genresJson = Json.encodeToString(genres),
    inLibrary = inLibrary,
    updatedAt = System.currentTimeMillis(),
)

fun LocalMangaEntity.toCbzManga() = CbzManga(
    id = id,
    title = title,
    thumbnailUrl = thumbnailUrl,
    sourceId = sourceId,
    sourceName = sourceName,
    author = author,
    artist = artist,
    status = status,
    description = description,
    genres = runCatching { Json.decodeFromString<List<String>>(genresJson) }.getOrDefault(emptyList()),
    inLibrary = inLibrary,
)
