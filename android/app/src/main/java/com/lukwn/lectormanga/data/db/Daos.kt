package com.lukwn.lectormanga.data.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface LocalLibraryDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertManga(manga: LocalMangaEntity)

    @Query("SELECT * FROM local_mangas WHERE id = :mangaId")
    suspend fun getManga(mangaId: Int): LocalMangaEntity?

    @Query("SELECT * FROM local_mangas WHERE id = :mangaId")
    fun observeManga(mangaId: Int): Flow<LocalMangaEntity?>

    @Query("SELECT * FROM local_mangas")
    suspend fun getAllMangas(): List<LocalMangaEntity>

    @Query("UPDATE local_mangas SET coverLocalPath = :path WHERE id = :mangaId")
    suspend fun setCoverPath(mangaId: Int, path: String?)

    @Query("DELETE FROM local_mangas WHERE id = :mangaId")
    suspend fun deleteManga(mangaId: Int)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertChapter(chapter: LocalChapterEntity)

    @Query("SELECT * FROM local_chapters WHERE id = :chapterId")
    suspend fun getChapter(chapterId: Int): LocalChapterEntity?

    @Query("SELECT * FROM local_chapters WHERE mangaId = :mangaId ORDER BY sourceOrder DESC")
    suspend fun getChaptersForManga(mangaId: Int): List<LocalChapterEntity>

    @Query("SELECT * FROM local_chapters WHERE mangaId = :mangaId ORDER BY sourceOrder DESC")
    fun observeChaptersForManga(mangaId: Int): Flow<List<LocalChapterEntity>>

    @Query("SELECT * FROM local_chapters")
    suspend fun getAllChapters(): List<LocalChapterEntity>

    @Query("DELETE FROM local_chapters WHERE id = :chapterId")
    suspend fun deleteChapter(chapterId: Int)

    @Query("DELETE FROM local_chapters WHERE mangaId = :mangaId")
    suspend fun deleteChaptersForManga(mangaId: Int)

    @Query("UPDATE local_chapters SET lastPageRead = :lastPageRead, isRead = CASE WHEN isRead = 1 THEN 1 ELSE :isRead END WHERE id = :chapterId")
    suspend fun updateChapterProgress(chapterId: Int, lastPageRead: Int, isRead: Boolean)

    @Query("UPDATE local_chapters SET isRead = :isRead, lastPageRead = CASE WHEN :isRead = 0 THEN 0 ELSE lastPageRead END WHERE id = :chapterId")
    suspend fun setChapterRead(chapterId: Int, isRead: Boolean)

    @Query("UPDATE local_chapters SET lastPageRead = :lastPageRead, isRead = :isRead, isBookmarked = :isBookmarked WHERE id = :chapterId")
    suspend fun setServerState(chapterId: Int, lastPageRead: Int, isRead: Boolean, isBookmarked: Boolean)

    @Query("UPDATE local_chapters SET isBookmarked = :isBookmarked WHERE id = :chapterId")
    suspend fun setBookmarked(chapterId: Int, isBookmarked: Boolean)

    /** The files stay; what was read in them belongs to the account. */
    @Query("UPDATE local_chapters SET lastPageRead = 0, isRead = 0, isBookmarked = 0")
    suspend fun resetReadingState()

    @Query("SELECT COUNT(*) FROM local_chapters WHERE mangaId = :mangaId")
    suspend fun countChaptersForManga(mangaId: Int): Int

    @Query(
        """
        SELECT m.id, m.title, m.coverLocalPath, m.thumbnailUrl, m.author, m.status,
               COUNT(c.id) AS chapterCount,
               SUM(CASE WHEN c.isRead = 0 THEN 1 ELSE 0 END) AS unreadCount,
               COALESCE(SUM(c.cbzSizeBytes), 0) AS totalBytes
        FROM local_mangas m
        INNER JOIN local_chapters c ON c.mangaId = m.id
        GROUP BY m.id
        ORDER BY MAX(c.downloadedAt) DESC
        """,
    )
    fun observeDownloadedSummaries(): Flow<List<LocalMangaSummary>>

    @Query(
        """
        SELECT m.id, m.title, m.coverLocalPath, m.thumbnailUrl, m.author, m.status,
               COUNT(c.id) AS chapterCount,
               SUM(CASE WHEN c.isRead = 0 THEN 1 ELSE 0 END) AS unreadCount,
               COALESCE(SUM(c.cbzSizeBytes), 0) AS totalBytes
        FROM local_mangas m
        INNER JOIN local_chapters c ON c.mangaId = m.id
        GROUP BY m.id
        ORDER BY MAX(c.downloadedAt) DESC
        """,
    )
    suspend fun getDownloadedSummaries(): List<LocalMangaSummary>

    @Query("SELECT COALESCE(SUM(cbzSizeBytes), 0) FROM local_chapters")
    fun observeTotalBytes(): Flow<Long>

    @Query("SELECT COUNT(*) FROM local_chapters")
    fun observeTotalChapters(): Flow<Int>
}

@Dao
interface DownloadDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(tasks: List<DownloadTaskEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(task: DownloadTaskEntity)

    @Query("SELECT * FROM download_tasks ORDER BY enqueuedAt ASC")
    fun observeAll(): Flow<List<DownloadTaskEntity>>

    @Query("SELECT * FROM download_tasks WHERE mangaId = :mangaId")
    fun observeForManga(mangaId: Int): Flow<List<DownloadTaskEntity>>

    @Query("SELECT * FROM download_tasks WHERE status = 'QUEUED' ORDER BY enqueuedAt ASC LIMIT 1")
    suspend fun getNextQueued(): DownloadTaskEntity?

    @Query("SELECT chapterId FROM download_tasks WHERE status IN ('QUEUED', 'DOWNLOADING')")
    suspend fun getActiveChapterIds(): List<Int>

    @Query("SELECT * FROM download_tasks WHERE chapterId = :chapterId")
    suspend fun getTask(chapterId: Int): DownloadTaskEntity?

    @Query("UPDATE download_tasks SET status = :status, downloadedPages = :downloaded, totalPages = :total, errorMessage = :error WHERE chapterId = :chapterId")
    suspend fun updateProgress(chapterId: Int, status: String, downloaded: Int, total: Int, error: String? = null)

    @Query("UPDATE download_tasks SET status = 'QUEUED', errorMessage = NULL WHERE status IN ('FAILED', 'CANCELLED')")
    suspend fun retryFailed()

    @Query("UPDATE download_tasks SET status = 'QUEUED', errorMessage = NULL WHERE status = 'DOWNLOADING'")
    suspend fun resetStaleDownloading()

    @Query("DELETE FROM download_tasks WHERE chapterId = :chapterId")
    suspend fun delete(chapterId: Int)

    @Query("DELETE FROM download_tasks")
    suspend fun clearAll()
}

@Dao
interface PendingProgressDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(entry: PendingProgressEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(entries: List<PendingProgressEntity>)

    @Query("SELECT * FROM pending_progress WHERE chapterId = :chapterId")
    suspend fun get(chapterId: Int): PendingProgressEntity?

    @Query("SELECT * FROM pending_progress WHERE mangaId = :mangaId")
    suspend fun getForManga(mangaId: Int): List<PendingProgressEntity>

    @Query("SELECT * FROM pending_progress ORDER BY updatedAt ASC")
    suspend fun getAll(): List<PendingProgressEntity>

    @Query("DELETE FROM pending_progress")
    suspend fun clearAll()

    @Query("DELETE FROM pending_progress WHERE chapterId = :chapterId AND updatedAt <= :updatedAt")
    suspend fun deleteIfOlderOrEqual(chapterId: Int, updatedAt: Long)
}
