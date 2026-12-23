package com.lukwn.lectormanga.data.library

import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.ui.common.isCopy
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.TemporalAdjusters
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

// «El número de la semana»: every Sunday, the new chapters of the series that are up to date, as an
// issue of a magazine. It is made from what the library has, and written down (`lector.issue`) when
// it is opened, so that it does not change while it is being read, on any device.
// Same as the web's features/issue/weekly-issue.ts: change both together.

const val ISSUE_META = "lector.issue"

/** With fewer there is no issue: it waits for the next Sunday and goes on gathering. */
private const val MIN_SERIES = 2
private const val MAX_SERIES = 12

/** With more to read, a series is not up to date. */
private const val MAX_CHAPTERS = 4

/** Before asking for its chapters: the count includes gaps and copies by other groups. */
private const val MAX_UNREAD = 30

/** Series that have just had the front page and give way to others. */
private const val LEAD_REST = 2
private const val WEEK_S = 7 * 86_400L

/** What is kept in the account. */
data class IssueRecord(
    val number: Int,
    /** In seconds. */
    val openedAt: Long,
    val series: List<Entry>,
    /** Mangas of the last front pages, the latest first. */
    val leads: List<Int>,
) {
    data class Entry(val manga: Int, val chapters: List<Int>)

    fun toJson(): String = buildJsonObject {
        put("number", number)
        put("openedAt", openedAt)
        putJsonArray("series") {
            series.forEach { entry ->
                addJsonObject {
                    put("manga", entry.manga)
                    putJsonArray("chapters") { entry.chapters.forEach { add(it) } }
                }
            }
        }
        putJsonArray("leads") { leads.forEach { add(it) } }
    }.toString()
}

/** [chapters] are in reading order and never empty. */
data class IssueSeries(val manga: MangaCard, val chapters: List<Chapter>)

data class Issue(
    val number: Int,
    /** The Sunday it came out. */
    val date: LocalDate,
    /** The one on the front page first. */
    val series: List<IssueSeries>,
    /** Null until it is opened. */
    val record: IssueRecord?,
)

private fun id(value: JsonElement?): Long? =
    (value as? JsonPrimitive)?.takeIf { !it.isString }?.content?.toLongOrNull()?.takeIf { it > 0 }

private fun intId(value: JsonElement?): Int? = id(value)?.takeIf { it <= Int.MAX_VALUE }?.toInt()

/** Null unless every one of them is an id. */
private fun ids(value: JsonElement?): List<Int>? {
    val array = value as? JsonArray ?: return null
    return array.mapNotNull(::intId).takeIf { it.size == array.size }
}

/** Null for anything that is not a whole record. */
fun parseIssueRecord(value: String?): IssueRecord? {
    if (value.isNullOrEmpty()) return null
    val root = runCatching { Json.parseToJsonElement(value) }.getOrNull() as? JsonObject ?: return null
    val items = root["series"] as? JsonArray ?: return null
    val series = items.mapNotNull { item ->
        val entry = item as? JsonObject ?: return@mapNotNull null
        val manga = intId(entry["manga"]) ?: return@mapNotNull null
        val chapters = ids(entry["chapters"])?.takeIf { it.isNotEmpty() } ?: return@mapNotNull null
        IssueRecord.Entry(manga, chapters)
    }
    if (series.size != items.size) return null
    return IssueRecord(
        number = intId(root["number"]) ?: return null,
        openedAt = id(root["openedAt"]) ?: return null,
        series = series,
        leads = ids(root["leads"]) ?: return null,
    )
}

/** The Sunday that starts at or before [now] (milliseconds), local time. */
fun lastSunday(now: Long, zone: ZoneId = ZoneId.systemDefault()): LocalDate =
    Instant.ofEpochMilli(now).atZone(zone).toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.SUNDAY))

private fun LocalDate.startsAt(zone: ZoneId): Long = atStartOfDay(zone).toEpochSecond()

/** An issue a week at most. */
fun isNewIssueDue(record: IssueRecord?, now: Long, zone: ZoneId = ZoneId.systemDefault()): Boolean =
    record == null || record.openedAt < lastSunday(now, zone).startsAt(zone)

/** Series that may be in the next issue, before knowing their chapters: started, few unread, not gathering. */
fun issueCandidates(library: List<MangaCard>): List<MangaCard> = library.filter {
    it.unreadCount in 1..MAX_UNREAD && it.lastReadAt() > 0 && batchSize(it.meta) == 0
}

/** What there is to read of a series, each chapter once, by the group being read when it can be. */
fun chaptersAhead(manga: MangaCard, chapters: List<Chapter>): List<Chapter> {
    val reached = manga.latestReadChapter?.sourceOrder ?: -1
    val group = manga.lastReadChapter?.scanlator?.trim().orEmpty()
    val ahead = chapters
        .filter { it.mangaId == manga.id && !it.isRead && it.sourceOrder > reached }
        .sortedBy { it.sourceOrder }
    val chosen = ArrayList<Chapter>()
    for (chapter in ahead) {
        val twin = chosen.indexOfFirst { isCopy(it, chapter) }
        if (twin < 0) {
            chosen.add(chapter)
        } else if (group.isNotEmpty() && chapter.scanlator?.trim() == group) {
            chosen[twin] = chapter
        }
    }
    return chosen
}

/** How far into it. */
private fun weight(manga: MangaCard): Double = manga.latestReadChapter?.chapterNumber ?: 0.0

/** The issue that has just come out; null while there is not enough for one. [chapters]: the unread ones. */
fun composeIssue(
    library: List<MangaCard>,
    chapters: List<Chapter>,
    previous: IssueRecord?,
    now: Long,
    zone: ZoneId = ZoneId.systemDefault(),
): Issue? {
    if (!isNewIssueDue(previous, now, zone)) return null
    val date = lastSunday(now, zone)
    val since = previous?.openedAt ?: (date.startsAt(zone) - WEEK_S)
    val series = issueCandidates(library)
        .map { IssueSeries(it, chaptersAhead(it, chapters)) }
        .filter { item ->
            item.chapters.size in 1..MAX_CHAPTERS &&
                item.chapters.any { (it.fetchedAt?.toLongOrNull() ?: 0L) > since }
        }
        .sortedWith(compareByDescending<IssueSeries> { weight(it.manga) }.thenBy { it.manga.id })
        .take(MAX_SERIES)
        .toMutableList()
    if (series.size < MIN_SERIES) return null

    val resting = previous?.leads.orEmpty().take(minOf(LEAD_REST, series.size - 1))
    val lead = series.indexOfFirst { it.manga.id !in resting }
    series.add(0, series.removeAt(lead))
    return Issue((previous?.number ?: 0) + 1, date, series, record = null)
}

/** What to write down when it is opened. */
fun recordOf(issue: Issue, previous: IssueRecord?, now: Long): IssueRecord {
    val lead = issue.series.first().manga.id
    return IssueRecord(
        number = issue.number,
        openedAt = now / 1000,
        series = issue.series.map { item -> IssueRecord.Entry(item.manga.id, item.chapters.map { it.id }) },
        leads = (listOf(lead) + previous?.leads.orEmpty().filter { it != lead }).take(LEAD_REST),
    )
}

/** An issue already opened, without what is no longer in the library; null if nothing is left. */
fun openedIssue(
    record: IssueRecord,
    library: List<MangaCard>,
    chapters: List<Chapter>,
    zone: ZoneId = ZoneId.systemDefault(),
): Issue? {
    val mangas = library.associateBy { it.id }
    val byId = chapters.associateBy { it.id }
    val series = record.series.mapNotNull { entry ->
        val manga = mangas[entry.manga]
        val own = entry.chapters.mapNotNull { byId[it] }
        if (manga != null && own.isNotEmpty()) IssueSeries(manga, own) else null
    }
    if (series.isEmpty()) return null
    return Issue(record.number, lastSunday(record.openedAt * 1000, zone), series, record)
}

/** Series of the issue with something left to read. */
fun seriesLeft(issue: Issue): List<IssueSeries> = issue.series.filter { item -> item.chapters.any { !it.isRead } }

/** Where to enter a series: what is left of it, or its start when it is all read. */
fun entryOf(series: IssueSeries): Chapter = series.chapters.firstOrNull { !it.isRead } ?: series.chapters.first()

data class IssuePlace(
    val series: IssueSeries,
    val previous: Chapter?,
    /** Next chapter of the same series. */
    val next: Chapter?,
    /** What comes after this series; null in the last one. */
    val nextSeries: IssueSeries?,
)

/** Where a chapter is in the issue; null when it is not in it. */
fun placeIn(issue: Issue, chapterId: Int): IssuePlace? {
    issue.series.forEachIndexed { index, series ->
        val at = series.chapters.indexOfFirst { it.id == chapterId }
        if (at >= 0) {
            return IssuePlace(
                series,
                previous = series.chapters.getOrNull(at - 1),
                next = series.chapters.getOrNull(at + 1),
                nextSeries = issue.series.getOrNull(index + 1),
            )
        }
    }
    return null
}
