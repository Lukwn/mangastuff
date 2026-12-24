package com.lukwn.lectormanga.data.discover

import com.lukwn.lectormanga.data.network.DiscoverMedia

/*
 * What «Descubrir» shows and says. Pure functions; web/src/features/home/discover-layout.ts
 * has the same rules (change both together).
 */

private const val LEAD_CANDIDATES = 3
private const val MORE_SIZE = 6
private const val BECAUSE_FULL = 6
private const val BECAUSE_ROW = 3
private const val POPULAR_SIZE = 10
private const val MIN_POPULAR = 3
private const val NEW_SIZE = 6

data class DiscoverPage(
    val lead: RecommendedItem?,
    val more: List<RecommendedItem>,
    val because: List<BecauseShelf>,
    val popular: List<DiscoverMedia>,
    val newReleases: List<DiscoverMedia>,
)

/** Nothing shows twice, and nothing [isKnown] (in the library or hidden) shows at all. */
fun layoutDiscover(
    forYou: List<RecommendedItem>,
    because: List<BecauseShelf>,
    trending: List<DiscoverMedia>,
    newReleases: List<DiscoverMedia>,
    isKnown: (DiscoverMedia) -> Boolean,
): DiscoverPage {
    val used = HashSet<Int>()
    fun free(media: DiscoverMedia) = media.id !in used && !isKnown(media)
    fun free(items: List<DiscoverMedia>) = items.filter(::free).distinctBy { it.id }

    val candidates = forYou.filter { free(it.media) }.distinctBy { it.media.id }
    val lead = candidates.take(LEAD_CANDIDATES).firstOrNull { !it.media.bannerImage.isNullOrBlank() }
        ?: candidates.firstOrNull()
    val more = candidates.filter { it !== lead }.take(MORE_SIZE)
    (listOfNotNull(lead) + more).forEach { used += it.media.id }

    val shelves = because.mapNotNull { shelf ->
        val items = free(shelf.items)
        // Rows of three, always full.
        val count = when {
            items.size >= BECAUSE_FULL -> BECAUSE_FULL
            items.size >= BECAUSE_ROW -> BECAUSE_ROW
            else -> return@mapNotNull null
        }
        shelf.copy(items = items.take(count)).also { kept -> kept.items.forEach { used += it.id } }
    }

    val popular = free(trending).take(POPULAR_SIZE).takeIf { it.size >= MIN_POPULAR }.orEmpty()
    popular.forEach { used += it.id }
    return DiscoverPage(lead, more, shelves, popular, free(newReleases).take(NEW_SIZE))
}

/** Why the big one is there; [highlights] are the parts of [text] that stand out. */
data class LeadReason(val text: String, val highlights: List<String>)

fun leadReason(reasons: List<String>, genreLabels: List<String>): LeadReason {
    val titles = reasons.take(2)
    if (titles.isNotEmpty()) return LeadReason("Para ti, porque lees ${joined(titles)}.", titles)
    val genres = genreLabels.map { it.lowercase() }
    if (genres.isEmpty()) return LeadReason("Para ti.", emptyList())
    return LeadReason("Para ti, por los géneros de tu biblioteca: ${joined(genres)}.", genres)
}

/** «31 tomos, terminado», or how it is going; null if AniList does not say. */
fun volumesLabel(media: DiscoverMedia): String? = when (media.status) {
    "FINISHED" -> when (val volumes = media.volumes ?: 0) {
        0 -> "Terminado"
        1 -> "1 tomo, terminado"
        else -> "$volumes tomos, terminado"
    }
    "RELEASING" -> "En publicación"
    "HIATUS" -> "En pausa"
    "CANCELLED" -> "Cancelado"
    else -> null
}

/** «Acción, aventura y drama»; with every origin, what is not Japanese says where it is from. */
fun genresLabel(media: DiscoverMedia, count: Int, origin: String): String? {
    val genres = media.genres.take(count).map { DiscoverGenres.label(it).lowercase() }
    val from = if (origin != "ALL") {
        null
    } else {
        when (media.countryOfOrigin) {
            "KR" -> "Manhwa"
            "CN", "TW" -> "Manhua"
            else -> null
        }
    }
    val list = joined(genres).takeIf { genres.isNotEmpty() }
    return when {
        from != null -> listOfNotNull(from, list).joinToString(", ")
        else -> list?.replaceFirstChar { it.uppercase() }
    }
}

/** Who made it, two at most. */
fun authorsLabel(media: DiscoverMedia): String? =
    Authors.creatorsOf(media.staff?.edges.orEmpty())
        .mapNotNull { creator -> creator.name.full?.takeIf { it.isNotBlank() } }
        .take(2)
        .takeIf { it.isNotEmpty() }
        ?.let(::joined)

/** «a», «a y b», «a, b y c». */
private fun joined(words: List<String>): String =
    if (words.size < 2) words.joinToString() else "${words.dropLast(1).joinToString()} y ${words.last()}"
