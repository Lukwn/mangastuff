package com.lukwn.lectormanga.data.network

import kotlinx.serialization.Serializable

@Serializable
data class AboutServer(
    val name: String = "",
    val version: String = "",
    val buildType: String = "",
)

@Serializable
data class LoginPayload(
    val accessToken: String = "",
    val refreshToken: String = "",
)

@Serializable
data class AccountSettings(
    val authMode: String? = null,
    val authUsername: String? = null,
)

@Serializable
data class CategoryRef(
    val id: Int,
    val name: String = "",
)

@Serializable
data class CategoryCount(
    val totalCount: Int = 0,
)

@Serializable
data class Category(
    val id: Int,
    val name: String,
    val order: Int = 0,
    val default: Boolean = false,
    val mangas: CategoryCount = CategoryCount(),
)

@Serializable
data class MetaEntry(
    val key: String,
    val value: String,
)

@Serializable
data class ChapterRef(
    val id: Int,
    val name: String = "",
    val lastPageRead: Int = 0,
    val lastReadAt: String? = null,
    val uploadDate: String? = null,
    val chapterNumber: Double = -1.0,
    val fetchedAt: String? = null, // seconds
    val sourceOrder: Int = 0,
    val scanlator: String? = null,
)

/** Which series the server skips when looking for new chapters; per account. */
@Serializable
data class UpdateExclusions(
    val excludeUnreadChapters: Boolean? = null,
    val excludeNotStarted: Boolean? = null,
) {
    val any: Boolean get() = excludeUnreadChapters == true || excludeNotStarted == true
}

@Serializable
data class CategoryNodes(
    val nodes: List<CategoryRef> = emptyList(),
)

@Serializable
data class MangaCard(
    val id: Int,
    val title: String,
    val thumbnailUrl: String? = null,
    val inLibrary: Boolean = false,
    val unreadCount: Int = 0,
    val downloadCount: Int = 0,
    val sourceId: String = "",
    val status: String? = null,
    val genre: List<String> = emptyList(),
    val inLibraryAt: String? = null,
    val meta: List<MetaEntry> = emptyList(),
    val categories: CategoryNodes = CategoryNodes(),
    val firstUnreadChapter: ChapterRef? = null,
    /** The furthest chapter read to the end. */
    val latestReadChapter: ChapterRef? = null,
    /** The last one opened, even if it is half-read; of a manga never read, any with `lastReadAt` 0. */
    val lastReadChapter: ChapterRef? = null,
    val latestUploadedChapter: ChapterRef? = null,
) {
    /** When something of it was read last, in seconds; 0 if never. */
    fun lastReadAt(): Long = lastReadChapter?.lastReadAt?.toLongOrNull() ?: 0L
}

@Serializable
data class SourceRef(
    val id: String = "",
    val displayName: String = "",
)

@Serializable
data class MangaDetail(
    val id: Int,
    val title: String,
    val thumbnailUrl: String? = null,
    val inLibrary: Boolean = false,
    val unreadCount: Int = 0,
    val downloadCount: Int = 0,
    val sourceId: String = "",
    val description: String? = null,
    val author: String? = null,
    val artist: String? = null,
    val genre: List<String> = emptyList(),
    val status: String? = null,
    val realUrl: String? = null,
    val initialized: Boolean = false,
    val lastFetchedAt: String? = null,
    val chaptersLastFetchedAt: String? = null,
    val meta: List<MetaEntry> = emptyList(),
    val source: SourceRef? = null,
    val categories: CategoryNodes = CategoryNodes(),
    val firstUnreadChapter: ChapterRef? = null,
    val lastReadChapter: ChapterRef? = null,
)

/** What it takes to tell the copies of a chapter apart (see `ui/common/ChapterCopies.kt`). */
interface NumberedChapter {
    val id: Int
    val chapterNumber: Double
    val sourceOrder: Int
    val scanlator: String?
    val isRead: Boolean
}

@Serializable
data class Chapter(
    override val id: Int,
    val mangaId: Int,
    val name: String,
    override val chapterNumber: Double = -1.0,
    override val sourceOrder: Int = 0,
    override val scanlator: String? = null,
    val uploadDate: String? = null, // milliseconds
    override val isRead: Boolean = false,
    val isBookmarked: Boolean = false,
    val isDownloaded: Boolean = false,
    val lastPageRead: Int = 0,
    val lastReadAt: String? = null, // seconds
    val pageCount: Int = -1,
    val fetchedAt: String? = null, // seconds
) : NumberedChapter

@Serializable
data class ServerDownloadChapter(
    val id: Int,
    val mangaId: Int,
)

/** An entry of the queue of chapters the server is downloading for itself. */
@Serializable
data class ServerDownload(
    val state: String, // DOWNLOADING, ERROR, FINISHED or QUEUED
    val progress: Float = 0f, // 0..1
    val chapter: ServerDownloadChapter,
)

/** A chapter with its manga: reading history and new chapters. */
@Serializable
data class ChapterWithManga(
    val id: Int,
    val name: String = "",
    val isRead: Boolean = false,
    val lastPageRead: Int = 0,
    val lastReadAt: String? = null, // seconds
    val fetchedAt: String? = null, // seconds
    val manga: ChapterManga,
)

@Serializable
data class ChapterManga(
    val id: Int,
    val title: String,
    val thumbnailUrl: String? = null,
    val inLibraryAt: String? = null, // seconds
    val meta: List<MetaEntry> = emptyList(),
    // Only the query of new chapters asks for these.
    val status: String? = null,
    val unreadCount: Int = 0,
    val firstUnreadChapter: ChapterRef? = null,
    val lastReadChapter: ChapterRef? = null,
)

@Serializable
data class FetchMangaAndChaptersResult(
    val manga: MangaDetail,
    val chapters: List<Chapter>,
)

@Serializable
data class FetchChapterPagesResult(
    val pages: List<String> = emptyList(),
    val chapter: ChapterPagesInfo? = null,
)

@Serializable
data class ChapterPagesInfo(
    val id: Int,
    val pageCount: Int = -1,
    val lastPageRead: Int = 0,
    val lastReadAt: String? = null, // seconds
    val isRead: Boolean = false,
)

@Serializable
data class SourceItem(
    val id: String,
    val name: String,
    val displayName: String,
    val lang: String,
    val iconUrl: String? = null,
    val supportsLatest: Boolean = false,
    val isConfigurable: Boolean = false,
    val contentWarning: String? = null, // SAFE, MIXED or NSFW
)

@Serializable
data class FetchSourceMangaResult(
    val hasNextPage: Boolean = false,
    val mangas: List<MangaCard> = emptyList(),
)

@Serializable
data class LibraryJobsInfo(
    val isRunning: Boolean = false,
    val totalJobs: Int = 0,
    val finishedJobs: Int = 0,
)

@Serializable
data class SortDefault(
    val index: Int = 0,
    val ascending: Boolean = false,
)

@Serializable
data class SourceFilter(
    val __typename: String = "",
    val name: String = "",
    val defaultBool: Boolean? = null,
    val defaultSelect: Int? = null,
    val defaultText: String? = null,
    val defaultTriState: String? = null,
    val defaultSort: SortDefault? = null,
    val values: List<String> = emptyList(),
    val filters: List<SourceFilter> = emptyList(),
)

data class FilterChange(
    val position: Int,
    val checkBoxState: Boolean? = null,
    val selectState: Int? = null,
    val textState: String? = null,
    val triState: String? = null,
    val sortIndex: Int? = null,
    val sortAscending: Boolean? = null,
    val groupChange: FilterChange? = null,
)

@Serializable
data class BookmarkedChapter(
    val id: Int,
    val name: String = "",
    val chapterNumber: Double = -1.0, // Float in the schema
    val isRead: Boolean = false,
    val lastPageRead: Int = 0,
    val pageCount: Int = -1, // -1 until its pages have been asked for
    val lastReadAt: String = "0", // seconds
    val isBookmarked: Boolean = true,
    val manga: ChapterManga,
)
