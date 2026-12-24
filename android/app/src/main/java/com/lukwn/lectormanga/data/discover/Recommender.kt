package com.lukwn.lectormanga.data.discover

import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.MetaEntry
import com.lukwn.lectormanga.ui.common.FormatUtils
import kotlin.math.ln1p
import kotlin.math.log2
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlinx.serialization.Serializable

/** What the recommender needs to know about a library manga. Times in Unix seconds, 0 if none. */
data class LibraryEntry(
    val id: Int,
    val title: String,
    val inLibraryAt: Long,
    val lastReadAt: Long,
    /** Number of the last chapter read, -1 if unknown. */
    val lastChapterNumber: Double,
)

data class WeightedEntry(val entry: LibraryEntry, val weight: Double)

/** A library manga already matched to AniList. */
@Serializable
data class Seed(val mediaId: Int, val title: String, val weight: Double)

data class MediaRecommendation(val id: Int, val rating: Int)

@Serializable
data class RankedRecommendation(
    val id: Int,
    val score: Double,
    /** Library titles that lead to it, the most relevant first. */
    val reasons: List<String>,
)

data class RecommendedItem(val media: DiscoverMedia, val reasons: List<String>)

/** [mediaId] is the AniList entry of the library manga that leads to [items]. */
data class BecauseShelf(val title: String, val mediaId: Int, val items: List<DiscoverMedia>)

data class PersonalShelves(
    val forYou: List<RecommendedItem> = emptyList(),
    val because: List<BecauseShelf> = emptyList(),
)

/** What is known about the AniList entry of a manga. */
sealed interface StoredId {
    /** Never searched, or too long ago. */
    data object Unknown : StoredId

    data object NotOnAniList : StoredId

    data class Found(val mediaId: Int) : StoredId
}

/**
 * Personal recommendations: which mangas the user cares about, which AniList entry each
 * one is, and how the entries other readers recommend add up. Pure functions; the web has
 * the same logic in features/home/recommender.ts (keep them in sync).
 */
object Recommender {
    const val MAX_SEEDS = 10

    /** Suwayomi metadata shared by every device (web and Android). */
    const val ANILIST_ID_META = "lector.anilistId"
    const val HIDDEN_MEDIA_PREFIX = "lector.hidden."

    private const val DAY_SECONDS = 86_400L
    private const val RECENCY_HALF_LIFE_DAYS = 45.0
    private const val RETRY_UNMATCHED_DAYS = 30L
    private const val UNMATCHED_PREFIX = "none:"

    /** Below this, it is safer to say the manga is not on AniList than to recommend from another one. */
    private const val MIN_TITLE_SIMILARITY = 0.85

    private const val FOR_YOU_SIZE = 7
    private const val BECAUSE_SHELVES = 2
    private const val BECAUSE_SIZE = 6
    private const val MIN_BECAUSE_SIZE = 3

    private val bracketed = Regex("""[(\[{][^)\]}]*[)\]}]""")
    private val spaces = Regex("""\s+""")
    private val apostrophes = Regex("""[’'`´]""")
    private val notWord = Regex("""[^\p{L}\p{N}]+""")
    private val subtitle = Regex("""\s*[:–—~]\s*|\s+-\s+""")

    /**
     * How much a manga says about the user's current taste: what was read lately and far in
     * counts most, something dropped after a few chapters almost nothing.
     */
    fun seedWeight(entry: LibraryEntry, nowSeconds: Long): Double {
        fun daysSince(seconds: Long) = max(0L, nowSeconds - seconds).toDouble() / DAY_SECONDS
        fun recency(seconds: Long) = 0.1 + 0.9 * 0.5.pow(daysSince(seconds) / RECENCY_HALF_LIFE_DAYS)
        // Never opened: adding it still says something, enough to start with a new library.
        if (entry.lastReadAt <= 0) return 0.05 * recency(entry.inLibraryAt)
        val chapters = max(1.0, entry.lastChapterNumber)
        val engagement = min(1.0, 0.25 + log2(1 + chapters) / 6)
        val dropped = chapters <= 3 && daysSince(entry.lastReadAt) > 30
        return recency(entry.lastReadAt) * engagement * (if (dropped) 0.2 else 1.0)
    }

    /** The most telling library mangas, best first. */
    fun pickSeeds(entries: List<LibraryEntry>, nowSeconds: Long, limit: Int = MAX_SEEDS): List<WeightedEntry> =
        entries.map { WeightedEntry(it, seedWeight(it, nowSeconds)) }
            .sortedWith(compareByDescending<WeightedEntry> { it.weight }.thenBy { it.entry.id })
            .take(limit)

    /** Title without what sources add to it: "Solo Leveling (Official) [Español]" → "Solo Leveling". */
    fun cleanTitle(title: String): String =
        title.replace(bracketed, " ").replace(spaces, " ").trim().ifEmpty { title.trim() }

    private fun comparable(title: String): String =
        FormatUtils.normalizeForSearch(title).replace(apostrophes, "").replace(notWord, " ").trim()

    /** The part before a subtitle: "Frieren: Beyond Journey's End" → "Frieren". */
    private fun mainTitle(title: String): String = title.split(subtitle, 2).first()

    /** 0–1. Exact titles win, then the title without its subtitle, then small spelling differences. */
    fun titleSimilarity(a: String, b: String): Double {
        val left = comparable(cleanTitle(a))
        val right = comparable(cleanTitle(b))
        if (left.isEmpty() || right.isEmpty()) return 0.0
        if (left == right) return 1.0
        val leftMain = comparable(mainTitle(cleanTitle(a)))
        val rightMain = comparable(mainTitle(cleanTitle(b)))
        if (leftMain.length >= 4 && (leftMain == right || rightMain == left)) return 0.9
        val leftPairs = left.zipWithNext().groupingBy { it }.eachCount()
        val rightPairs = right.zipWithNext().groupingBy { it }.eachCount()
        val shared = leftPairs.entries.sumOf { (pair, count) -> min(count, rightPairs[pair] ?: 0) }
        val total = left.length - 1 + right.length - 1
        return if (total > 0) min(0.99, 2.0 * shared / total) else 0.0
    }

    /** The search result that really is [title], or null. */
    fun bestTitleMatch(title: String, candidates: List<DiscoverMedia>): Int? =
        candidates
            .map { media -> media to (media.allTitles().maxOfOrNull { titleSimilarity(title, it) } ?: 0.0) }
            .filter { it.second >= MIN_TITLE_SIMILARITY }
            .maxWithOrNull(compareBy({ it.second }, { it.first.popularity ?: 0 }))
            ?.first?.id

    /**
     * Adds up what readers recommend after each seed. Being recommended from several mangas
     * beats a lot of votes from a single one: votes count logarithmically, and relative to
     * the most voted recommendation of the same seed (popular mangas gather more votes).
     */
    fun rank(seeds: List<Seed>, recommendations: Map<Int, List<MediaRecommendation>>): List<RankedRecommendation> {
        val seedIds = seeds.map { it.mediaId }.toSet()
        val points = LinkedHashMap<Int, MutableList<Pair<String, Double>>>()
        for (seed in seeds) {
            val voted = recommendations[seed.mediaId].orEmpty().filter { it.rating > 0 }
            val top = voted.maxOfOrNull { it.rating } ?: continue
            for (item in voted) {
                if (item.id in seedIds) continue
                points.getOrPut(item.id) { mutableListOf() } +=
                    seed.title to seed.weight * (ln1p(item.rating.toDouble()) / ln1p(top.toDouble()))
            }
        }
        return points
            .map { (id, reasons) ->
                RankedRecommendation(
                    id = id,
                    score = reasons.sumOf { it.second },
                    reasons = reasons.sortedByDescending { it.second }.map { it.first },
                )
            }
            .sortedWith(compareByDescending<RankedRecommendation> { it.score }.thenBy { it.id })
    }

    /**
     * "For you" plus one shelf per main seed, without repeating a manga between shelves.
     * [isVisible] leaves out what is in the library, hidden or filtered; there are more
     * candidates than places, so the shelves fill up again.
     */
    fun buildShelves(
        ranked: List<RankedRecommendation>,
        seeds: List<Seed>,
        media: Map<Int, DiscoverMedia>,
        isVisible: (DiscoverMedia) -> Boolean,
    ): PersonalShelves {
        val visible = ranked.mapNotNull { item ->
            media[item.id]?.takeIf(isVisible)?.let { RecommendedItem(it, item.reasons) }
        }
        val forYou = visible.take(FOR_YOU_SIZE)
        val used = forYou.mapTo(HashSet()) { it.media.id }
        val because = mutableListOf<BecauseShelf>()
        for (seed in seeds) {
            if (because.size == BECAUSE_SHELVES) break
            val items = visible
                .filter { it.media.id !in used && seed.title in it.reasons }
                .take(BECAUSE_SIZE)
                .map { it.media }
            if (items.size < MIN_BECAUSE_SIZE) continue
            items.forEach { used += it.id }
            because += BecauseShelf(seed.title, seed.mediaId, items)
        }
        return PersonalShelves(forYou, because)
    }

    /** "Por Solo Leveling y Tower of God" */
    fun reasonLabel(reasons: List<String>): String = when (reasons.size) {
        0 -> ""
        1 -> "Por ${reasons[0]}"
        2 -> "Por ${reasons[0]} y ${reasons[1]}"
        else -> "Por ${reasons[0]}, ${reasons[1]} y ${reasons.size - 2} más"
    }

    /**
     * Value of the AniList id metadata of a manga. Not finding it is remembered too (with
     * the date), or it would be searched again on every visit.
     */
    fun encodeAniListId(mediaId: Int?, nowSeconds: Long): String =
        mediaId?.toString() ?: "$UNMATCHED_PREFIX${nowSeconds / DAY_SECONDS}"

    fun decodeAniListId(value: String?, nowSeconds: Long): StoredId {
        if (value == null) return StoredId.Unknown
        if (value.startsWith(UNMATCHED_PREFIX)) {
            val day = value.removePrefix(UNMATCHED_PREFIX).toLongOrNull() ?: return StoredId.Unknown
            val age = nowSeconds / DAY_SECONDS - day
            return if (age in 0 until RETRY_UNMATCHED_DAYS) StoredId.NotOnAniList else StoredId.Unknown
        }
        return value.toIntOrNull()?.takeIf { it > 0 }?.let { StoredId.Found(it) } ?: StoredId.Unknown
    }

    fun storedId(meta: List<MetaEntry>, nowSeconds: Long): StoredId =
        decodeAniListId(meta.firstOrNull { it.key == ANILIST_ID_META }?.value, nowSeconds)
}

fun MangaCard.toLibraryEntry() = LibraryEntry(
    id = id,
    title = title,
    inLibraryAt = inLibraryAt?.toLongOrNull() ?: 0L,
    lastReadAt = lastReadAt(),
    lastChapterNumber = latestReadChapter?.chapterNumber ?: -1.0,
)

/** Finds library mangas by title and, for the ones already matched, by AniList id. */
class LibraryIndex(mangas: List<MangaCard>, nowSeconds: Long) {
    private val titles = mangas.associateBy { FormatUtils.normalizeForSearch(it.title) }
    private val mediaIds: Map<Int, MangaCard> = buildMap {
        for (manga in mangas) {
            (Recommender.storedId(manga.meta, nowSeconds) as? StoredId.Found)?.let { put(it.mediaId, manga) }
        }
    }

    operator fun contains(mediaId: Int): Boolean = mediaId in mediaIds

    operator fun contains(media: DiscoverMedia): Boolean = matching(media) != null

    fun matching(mediaId: Int): MangaCard? = mediaIds[mediaId]

    fun matching(media: DiscoverMedia): MangaCard? =
        mediaIds[media.id] ?: media.allTitles().firstNotNullOfOrNull { titles[FormatUtils.normalizeForSearch(it)] }
}
