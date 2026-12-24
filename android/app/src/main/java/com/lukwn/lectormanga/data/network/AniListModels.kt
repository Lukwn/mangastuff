package com.lukwn.lectormanga.data.network

import kotlinx.serialization.Serializable

@Serializable
data class AniListTitle(
    val romaji: String? = null,
    val english: String? = null,
    val native: String? = null,
)

@Serializable
data class AniListCover(
    val large: String? = null,
    val extraLarge: String? = null,
    val color: String? = null,
)

@Serializable
data class AniListDate(
    val year: Int? = null,
    val month: Int? = null,
)

@Serializable
data class DiscoverMedia(
    val id: Int,
    val title: AniListTitle = AniListTitle(),
    val synonyms: List<String> = emptyList(),
    val coverImage: AniListCover = AniListCover(),
    val bannerImage: String? = null,
    val averageScore: Int? = null,
    val popularity: Int? = null,
    val status: String? = null,
    val countryOfOrigin: String? = null,
    val format: String? = null,
    val genres: List<String> = emptyList(),
    val chapters: Int? = null,
    val volumes: Int? = null,
    /** Only requested for what «Para ti» may show. */
    val staff: MediaStaff? = null,
    val startDate: AniListDate? = null,
    val siteUrl: String? = null,
    val description: String? = null,
    val isAdult: Boolean? = null,
    /** Only requested in recommendations, which may include anime. */
    val type: String? = null,
) {
    fun displayTitle(): String =
        title.english?.takeIf { it.isNotBlank() }
            ?: title.romaji?.takeIf { it.isNotBlank() }
            ?: title.native.orEmpty()

    fun allTitles(): List<String> =
        (listOfNotNull(title.english, title.romaji, title.native) + synonyms).filter { it.isNotBlank() }

    fun altTitles(): List<String> = buildList {
        title.english?.takeIf { it.isNotBlank() }?.let(::add)
        title.romaji?.takeIf { it.isNotBlank() }?.let(::add)
        synonyms.filter { it.isNotBlank() }.take(4).forEach(::add)
    }.distinct()

    fun bestCover(): String? = coverImage.large ?: coverImage.extraLarge
}

data class DiscoverHomeData(
    val trending: List<DiscoverMedia>,
    val newReleases: List<DiscoverMedia>,
)

data class DiscoverPageResult(
    val items: List<DiscoverMedia>,
    val hasNextPage: Boolean,
)

@Serializable
data class StaffName(val full: String? = null, val native: String? = null)

@Serializable
data class StaffRef(val id: Int, val name: StaffName = StaffName())

@Serializable
data class MediaStaff(val edges: List<StaffEdge> = emptyList())

/** Someone who worked on a manga, and as what. */
@Serializable
data class StaffEdge(val role: String? = null, val node: StaffRef)

@Serializable
data class Staff(
    val id: Int,
    val name: StaffName = StaffName(),
    val yearsActive: List<Int>? = null,
)

/** A manga someone worked on. */
@Serializable
data class StaffWorkEdge(val staffRole: String? = null, val node: DiscoverMedia)

data class StaffPage(val staff: Staff, val works: List<StaffWorkEdge>)

/** A manga related to another, and how (`relationType` of AniList). */
@Serializable
data class RelationEdge(val relationType: String? = null, val node: DiscoverMedia? = null)

data class MediaExtras(
    val recommendations: List<DiscoverMedia> = emptyList(),
    val relations: List<RelationEdge> = emptyList(),
)

data class CastMember(val id: Int, val role: String?, val name: StaffName, val imageUrl: String?)
