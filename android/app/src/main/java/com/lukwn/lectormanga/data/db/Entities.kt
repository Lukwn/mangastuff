package com.lukwn.lectormanga.data.db

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "local_mangas")
data class LocalMangaEntity(
    @PrimaryKey val id: Int,
    val title: String,
    val thumbnailUrl: String? = null,
    val coverLocalPath: String? = null,
    val sourceId: String = "",
    val sourceName: String? = null,
    val author: String? = null,
    val artist: String? = null,
    val status: String? = null,
    val description: String? = null,
    val genresJson: String = "[]",
    val inLibrary: Boolean = false,
    val updatedAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "local_chapters")
data class LocalChapterEntity(
    @PrimaryKey val id: Int,
    val mangaId: Int,
    val name: String,
    val chapterNumber: Double = -1.0,
    val sourceOrder: Int = 0,
    val scanlator: String? = null,
    val uploadDateMs: Long = 0L,
    val pageCount: Int = 0,
    val cbzUri: String,
    val cbzFileName: String,
    val cbzSizeBytes: Long,
    val downloadedAt: Long = System.currentTimeMillis(),
    val lastPageRead: Int = 0,
    val isRead: Boolean = false,
    val isBookmarked: Boolean = false,
)

@Entity(tableName = "download_tasks")
data class DownloadTaskEntity(
    @PrimaryKey val chapterId: Int,
    val mangaId: Int,
    val mangaTitle: String,
    val mangaThumbnailUrl: String? = null,
    val chapterName: String,
    val chapterNumber: Double = -1.0,
    val sourceOrder: Int = 0,
    val scanlator: String? = null,
    val uploadDateMs: Long = 0L,
    val status: String = STATUS_QUEUED,
    val downloadedPages: Int = 0,
    val totalPages: Int = 0,
    val errorMessage: String? = null,
    val enqueuedAt: Long = System.currentTimeMillis(),
) {
    companion object {
        const val STATUS_QUEUED = "QUEUED"
        const val STATUS_DOWNLOADING = "DOWNLOADING"
        const val STATUS_FAILED = "FAILED"
        const val STATUS_CANCELLED = "CANCELLED"
    }
}

@Entity(tableName = "pending_progress")
data class PendingProgressEntity(
    @PrimaryKey val chapterId: Int,
    val mangaId: Int,
    val lastPageRead: Int,
    val isRead: Boolean,
    val updatedAt: Long = System.currentTimeMillis(),
)

data class LocalMangaSummary(
    val id: Int,
    val title: String,
    val coverLocalPath: String?,
    val thumbnailUrl: String?,
    val author: String?,
    val status: String?,
    val chapterCount: Int,
    val unreadCount: Int,
    val totalBytes: Long,
)
