package com.lukwn.lectormanga.ui.ending

import com.lukwn.lectormanga.data.clips.Clip
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.ui.common.copiesOf
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlin.math.roundToInt

// Mirror of web/src/features/ending/series-ending.ts (and inReadingOrder and evenly of
// ending-page.tsx): change both together.

/** Read share of the chapters from which having read the last one counts as having finished. */
private const val MIN_READ_SHARE = 0.9
/** With fewer dates than this share, the dates say nothing of the whole. */
private const val MIN_DATED_SHARE = 0.6

private class Distinct(
    /** Negative when the source does not number it. */
    val number: Double,
    var read: Boolean = false,
    /** Milliseconds; 0 if unknown. */
    var readAt: Long = 0L,
)

private fun epochMs(date: LocalDateTime) = date.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()

private fun localDate(ms: Long) = Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()).toLocalDateTime()

/** One entry per chapter: several scanlations of a number are the same one, read if any is. */
private fun distinctChapters(chapters: List<Chapter>, justRead: Int?, nowMs: Long): List<Distinct> {
    val byKey = LinkedHashMap<String, Distinct>()
    for (chapter in chapters) {
        val number = chapter.chapterNumber
        val key = if (number >= 0) "n$number" else "i${chapter.id}"
        val entry = byKey.getOrPut(key) { Distinct(number) }
        val fresh = chapter.id == justRead
        if (!fresh && !chapter.isRead) continue
        entry.read = true
        // `lastReadAt` is in seconds.
        val readAt = if (fresh) nowMs else (chapter.lastReadAt?.toLongOrNull() ?: 0L) * 1000
        entry.readAt = maxOf(entry.readAt, readAt)
    }
    return byKey.values.toList()
}

fun isSeriesFinished(status: String?, chapters: List<Chapter>, justRead: Int? = null): Boolean {
    if (status != "COMPLETED" && status != "PUBLISHING_FINISHED") return false
    val last = chapters.maxByOrNull { it.sourceOrder } ?: return false
    // Read by any group counts.
    if ((copiesOf(chapters, last.id) + last).none { it.isRead || it.id == justRead }) return false
    val distinct = distinctChapters(chapters, justRead, 0L)
    return distinct.count { it.read } >= distinct.size * MIN_READ_SHARE
}

fun readCount(chapters: List<Chapter>, justRead: Int?): Int = distinctChapters(chapters, justRead, 0L).count { it.read }

data class ReadingSpan(
    val start: LocalDateTime,
    val end: LocalDateTime,
    /** Calendar days, both included. */
    val days: Int,
)

fun readingSpan(chapters: List<Chapter>, justRead: Int?, now: LocalDateTime): ReadingSpan? {
    val read = distinctChapters(chapters, justRead, epochMs(now)).filter { it.read }
    val dates = read.filter { it.readAt > 0 }.map { it.readAt }
    if (dates.isEmpty() || dates.size < read.size * MIN_DATED_SHARE) return null
    val start = localDate(dates.minOf { it })
    val end = localDate(dates.maxOf { it })
    return ReadingSpan(start, end, ChronoUnit.DAYS.between(start.toLocalDate(), end.toLocalDate()).toInt() + 1)
}

private val SPANISH = Locale("es", "ES")
private val DAY_MONTH = DateTimeFormatter.ofPattern("d 'de' MMMM", SPANISH)
private val DAY_MONTH_YEAR = DateTimeFormatter.ofPattern("d 'de' MMMM 'de' yyyy", SPANISH)

/** «6 de noviembre», with the year when it is not the current one. */
fun longDate(date: LocalDate, now: LocalDate): String =
    (if (date.year == now.year) DAY_MONTH else DAY_MONTH_YEAR).format(date)

data class SentencePiece(val text: String, val strong: Boolean)

private fun strong(text: String) = SentencePiece(text, true)
private fun plain(text: String) = SentencePiece(text, false)

fun endingSentence(count: Int, span: ReadingSpan?, now: LocalDateTime): List<SentencePiece> {
    val chapters = if (count == 1) "Un capítulo" else "$count capítulos"
    if (span == null) return listOf(strong("$chapters."))
    val today = span.end.toLocalDate() == now.toLocalDate()
    val end = if (today) "hoy." else "${longDate(span.end.toLocalDate(), now.toLocalDate())}."
    if (span.days == 1) {
        return listOf(strong(chapters), plain(" en "), strong("un solo día,"), plain(if (today) " " else " el "), strong(end))
    }
    return listOf(
        strong(chapters),
        plain(" en "),
        strong("${span.days} días."),
        plain(" Empezaste el "),
        strong(longDate(span.start.toLocalDate(), now.toLocalDate())),
        plain(if (today) " y has acabado " else " y acabaste el "),
        strong(end),
    )
}

data class VolumeReading(
    val caption: String?,
    /** Calendar days it took, and chapters of it with a date. */
    val days: Int,
    val chapters: Int,
)

data class VolumeReadings(val readings: List<VolumeReading>, val fastest: Int)

/** «Del tirón, el 28 de noviembre.», «Del 6 al 8 de noviembre.»… */
private fun caption(days: List<LocalDate>, chapters: Int, now: LocalDate): String {
    val first = days.first()
    val last = days.last()
    if (days.size == 1) return "${if (chapters > 1) "Del tirón, el" else "El"} ${longDate(first, now)}."
    val sameMonth = first.year == last.year && first.month == last.month
    val from = if (sameMonth) first.dayOfMonth.toString() else longDate(first, now)
    val to = longDate(last, now)
    return if (days.size == 2) "El $from y el $to." else "Del $from al $to."
}

/**
 * When each volume was read, in the order given, and which one went fastest. [volumes] holds
 * the first and last chapter of each, when known.
 */
fun volumeReadings(
    volumes: List<List<Double>?>,
    chapters: List<Chapter>,
    justRead: Int?,
    now: LocalDateTime,
): VolumeReadings {
    val distinct = distinctChapters(chapters, justRead, epochMs(now))
    val readings = volumes.map { range ->
        val inside = if (range == null || range.size < 2) {
            emptyList()
        } else {
            distinct.filter { it.number >= 0 && it.number >= range[0] && it.number <= range[1] }
        }
        val dated = inside.filter { it.read && it.readAt > 0 }
        if (dated.isEmpty() || dated.size * 2 < inside.size) {
            VolumeReading(null, 0, 0)
        } else {
            val days = dated.map { localDate(it.readAt).toLocalDate() }.sorted().distinct()
            VolumeReading(caption(days, dated.size, now.toLocalDate()), days.size, dated.size)
        }
    }

    var fastest = -1
    readings.forEachIndexed { index, reading ->
        if (reading.caption == null) return@forEachIndexed
        val best = readings.getOrNull(fastest)
        if (best == null || reading.days < best.days ||
            (reading.days == best.days && reading.chapters >= best.chapters)
        ) {
            fastest = index
        }
    }
    return VolumeReadings(readings, maxOf(fastest, 0))
}

/** By chapter and page. */
fun inReadingOrder(clips: List<Clip>, chapters: List<Chapter>): List<Clip> {
    val order = chapters.associate { it.id to it.sourceOrder }
    return clips.sortedWith(compareBy<Clip> { order[it.chapterId] ?: Int.MAX_VALUE }.thenBy { it.page })
}

/** At most [max] of [items], spread from the first to the last. */
fun <T> evenly(items: List<T>, max: Int): List<T> {
    if (items.size <= max) return items
    return List(max) { items[(it * (items.size - 1).toDouble() / (max - 1)).roundToInt()] }
}
