package com.lukwn.lectormanga.ui.manga

import com.lukwn.lectormanga.data.covers.Volume
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.ui.common.ChapterLabel
import com.lukwn.lectormanga.ui.common.FormatUtils
import kotlin.math.floor

// Which chapters go in which volume. Never put one under a volume we are not reasonably sure of.
// The web has the same rules in features/manga/volume-groups.ts (plus the short title of
// volume-shelf.tsx and the main button of volume-panel.tsx): change both together.

data class VolumeGroup(
    /** «v7», «loose:7:61», «loose:116:»… */
    val key: String,
    /** Null for chapters between volumes, or outside them. */
    val volume: String?,
    /** Of a loose group: the volumes around it, when there are. */
    val after: String?,
    val before: String?,
    /** In reading order. */
    val chapters: List<Chapter>,
    /** Distinct chapters: copies by several groups count once, and it is read if any of them is. */
    val total: Int,
    val read: Int,
)

enum class ReadKind { START, CONTINUE, REREAD }

data class ReadTarget(val chapter: Chapter, val kind: ReadKind)

private data class Range(val volume: Double, val first: Double, val last: Double)

/** [volume] is null for a loose place, which is told apart by the volumes around it. */
private data class Place(val volume: Double?, val after: Double? = null, val before: Double? = null)

/** A gap this short right after a volume is its tail. */
private const val TAIL_AT_MOST = 2
/** Chapters a single volume without range can hold. */
private val WHOLE_VOLUME = 3..25
/** Going back this far in numbers, this often, means the source numbers each season from 1. */
private const val RESTART_DROP = 5
private const val RESTART_SHARE = 0.1

private val VOLUME_PREFIX =
    Regex("""^\s*[\[(]?\s*(?:volume|volumen|vol|tomo)\.?\s*0*([0-9]+(?:\.[0-9]+)?)""", RegexOption.IGNORE_CASE)

/** The volume at the start of a name such as «Vol.7 Ch.55 - Title». */
fun namedVolume(name: String): Double? = VOLUME_PREFIX.find(name)?.groupValues?.get(1)?.toDouble()

private val Chapter.isNumbered: Boolean get() = chapterNumber >= 0

private fun startsAgain(ordered: List<Chapter>): Boolean {
    val numbered = ordered.filter { it.isNumbered }
    var highest = 0.0
    var back = 0
    for (chapter in numbered) {
        if (highest - chapter.chapterNumber > RESTART_DROP) back++
        highest = maxOf(highest, chapter.chapterNumber)
    }
    return back > numbered.size * RESTART_SHARE
}

/** Volume by chapter id, or nothing when the names cannot be trusted. */
private fun trustedNames(ordered: List<Chapter>): Map<Int, Double> {
    val names = LinkedHashMap<Int, Double>()
    var previous = 0.0
    for (chapter in ordered) {
        val volume = namedVolume(chapter.name) ?: continue
        if (volume < previous) return emptyMap()
        previous = volume
        names[chapter.id] = volume
    }
    val numbered = ordered.filter { it.isNumbered }
    val withName = numbered.count { it.id in names }
    return if (withName * 2 >= numbered.size) names else emptyMap()
}

private fun namedRanges(ordered: List<Chapter>, names: Map<Int, Double>): List<Range> {
    val ranges = LinkedHashMap<Double, Range>()
    for (chapter in ordered) {
        if (!chapter.isNumbered) continue
        val volume = names[chapter.id] ?: continue
        val number = chapter.chapterNumber
        val range = ranges[volume]
        ranges[volume] = Range(volume, minOf(number, range?.first ?: number), maxOf(number, range?.last ?: number))
    }
    return ranges.values.toList()
}

/** The same volume, an overlap, or chapters on the wrong side of it. */
private fun contradicts(listed: Range, named: Range): Boolean {
    if (listed.volume == named.volume) return true
    return if (listed.volume < named.volume) listed.last >= named.first else listed.first <= named.last
}

/** By volume number, each starting after the one before; what the names say wins. */
private fun volumeRanges(volumes: List<Volume>, named: List<Range>): List<Range> {
    val listed = volumes.mapNotNull { item ->
        val volume = item.volume.toDoubleOrNull() ?: return@mapNotNull null
        val chapters = item.chapters?.takeIf { it.size >= 2 } ?: return@mapNotNull null
        Range(volume, chapters[0], chapters[1])
    }.filter { range -> named.none { contradicts(range, it) } }
    val kept = ArrayList<Range>()
    for (range in (listed + named).sortedBy { it.volume }) {
        val previous = kept.lastOrNull()
        if (previous == null || range.first > previous.first) kept.add(range)
    }
    return kept
}

private fun loose(after: Double?, before: Double?) = Place(null, after, before)

/** Where the numbers between two ranged volumes go. [between]: the volumes of the list there. */
private fun gapPlace(numbers: List<Double>, after: Double, before: Double, between: List<Double>): Place {
    val whole = numbers.mapTo(HashSet()) { floor(it) }.size
    if (between.isEmpty() && whole <= TAIL_AT_MOST) return Place(after)
    if (between.size == 1 && whole in WHOLE_VOLUME) return Place(between[0])
    return loose(after, before)
}

private fun placeNumbers(numbers: Set<Double>, ranges: List<Range>, volumes: List<Double>): Map<Double, Place> {
    val places = HashMap<Double, Place>()
    val gaps = LinkedHashMap<Int, MutableList<Double>>()
    val first = ranges.firstOrNull()
    for (number in numbers) {
        val at = ranges.indexOfLast { it.first <= number }
        val range = ranges.getOrNull(at)
        when {
            range == null -> places[number] = if (first?.volume == 1.0) Place(1.0) else loose(null, first?.volume)
            number < floor(range.last) + 1 -> places[number] = Place(range.volume)
            at == ranges.lastIndex -> places[number] = loose(range.volume, null)
            else -> gaps.getOrPut(at) { ArrayList() }.add(number)
        }
    }
    for ((at, gap) in gaps) {
        val after = ranges[at].volume
        val before = ranges[at + 1].volume
        val between = volumes.filter { it > after && it < before }
        val place = gapPlace(gap, after, before, between)
        for (number in gap) places[number] = place
    }
    return places
}

/** Volume numbers print as «7» or «7.5», never «7.0». */
private fun text(volume: Double?): String? = volume?.let(FormatUtils::chapterNumber)

private fun keyOf(place: Place): String =
    if (place.volume == null) "loose:${text(place.after).orEmpty()}:${text(place.before).orEmpty()}"
    else "v${text(place.volume)}"

/** A loose group goes right before the volume that follows it. */
private val PLACE_ORDER = compareBy<Place>(
    { it.volume ?: it.before ?: Double.MAX_VALUE },
    { it.volume != null },
)

/** The chapters of each place; one without number goes with the chapter before it. */
private fun fillPlaces(ordered: List<Chapter>, placeOf: (Chapter) -> Place?): List<Pair<Place, List<Chapter>>> {
    val filled = LinkedHashMap<String, Pair<Place, MutableList<Chapter>>>()
    val leading = ArrayList<Chapter>()
    var current: Place? = null
    for (chapter in ordered) {
        current = placeOf(chapter) ?: current
        val place = current
        if (place == null) {
            leading.add(chapter)
            continue
        }
        filled.getOrPut(keyOf(place)) { place to ArrayList() }.second.add(chapter)
    }
    val groups = filled.values.sortedWith(compareBy(PLACE_ORDER) { it.first })
    groups.firstOrNull()?.second?.addAll(0, leading)
    return groups
}

private fun toGroup(place: Place, chapters: List<Chapter>, isRead: (Chapter) -> Boolean): VolumeGroup {
    val read = LinkedHashMap<Any, Boolean>()
    for (chapter in chapters) {
        val id: Any = if (chapter.isNumbered) chapter.chapterNumber else "id:${chapter.id}"
        read[id] = isRead(chapter) || read[id] == true
    }
    return VolumeGroup(
        key = keyOf(place),
        volume = text(place.volume),
        after = if (place.volume == null) text(place.after) else null,
        before = if (place.volume == null) text(place.before) else null,
        chapters = chapters,
        total = read.size,
        read = read.values.count { it },
    )
}

private fun distinctNumbers(chapters: List<Chapter>): Set<Double> =
    chapters.filter { it.isNumbered }.mapTo(LinkedHashSet()) { it.chapterNumber }

/** Enough to show by volumes: two of them, holding at least half of the numbered chapters. */
private fun isWorthShowing(groups: List<VolumeGroup>, chapters: List<Chapter>): Boolean {
    val inVolumes = groups.filter { it.volume != null }
    val held = distinctNumbers(inVolumes.flatMap { it.chapters })
    return inVolumes.size >= 2 && held.size * 2 >= distinctNumbers(chapters).size
}

/** The chapters by volume, in reading order, or null when they cannot be told apart well enough. */
fun groupByVolume(
    volumes: List<Volume>,
    chapters: List<Chapter>,
    isRead: (Chapter) -> Boolean = { it.isRead },
): List<VolumeGroup>? {
    val ordered = chapters.sortedBy { it.sourceOrder }
    if (startsAgain(ordered)) return null

    val names = trustedNames(ordered)
    val ranges = volumeRanges(volumes, namedRanges(ordered, names))
    val listed = (volumes.mapNotNull { it.volume.toDoubleOrNull() } + names.values).distinct()
    val unnamed = ordered.filter { it.id !in names }
    val places = placeNumbers(distinctNumbers(unnamed), ranges, listed)

    val groups = fillPlaces(ordered) { chapter ->
        names[chapter.id]?.let { Place(it) } ?: if (chapter.isNumbered) places[chapter.chapterNumber] else null
    }.map { (place, held) -> toGroup(place, held, isRead) }

    return groups.takeIf { isWorthShowing(it, ordered) }
}

fun groupTitle(volume: String?, after: String?, before: String?): String = when {
    volume != null -> "Tomo $volume"
    after != null && before != null -> "Entre el $after y el $before"
    after != null -> "Después del $after"
    else -> "Antes del $before"
}

fun groupTitle(group: VolumeGroup): String = groupTitle(group.volume, group.after, group.before)

/** Short enough to go under a cover. */
fun groupShortTitle(group: VolumeGroup): String = when {
    group.volume != null -> group.volume
    group.after != null && group.before != null -> "Entre ${group.after} y ${group.before}"
    group.after != null -> "Tras ${group.after}"
    else -> "Antes de ${group.before}"
}

private fun numbersCaption(chapters: List<Chapter>): String {
    val numbers = distinctNumbers(chapters)
    if (numbers.isEmpty()) return ""
    val first = ChapterLabel.number(numbers.min())
    val last = ChapterLabel.number(numbers.max())
    return if (first == last) "Capítulo $first" else "Capítulos $first a $last"
}

/** «Capítulos 55 a 63, 3 de 9 leídos». */
fun groupCaption(chapters: List<Chapter>, total: Int, read: Int): String {
    val numbers = numbersCaption(chapters)
    val state = when (read) {
        0 -> ""
        total -> "leído"
        else -> "$read de $total leídos"
    }
    if (numbers.isNotEmpty() && state.isNotEmpty()) return "$numbers, $state"
    // Without numbers the state stands alone.
    return numbers.ifEmpty { if (state.startsWith('l')) "L" + state.drop(1) else state }
}

fun groupCaption(group: VolumeGroup): String = groupCaption(group.chapters, group.total, group.read)

/**
 * The first chapter not read by any group, or the start once all are. Pass the same [isRead] as
 * to [groupByVolume]; [lastPageRead] is apart because the device may be ahead of the server.
 */
fun readTarget(
    group: VolumeGroup,
    isRead: (Chapter) -> Boolean = { it.isRead },
    lastPageRead: (Chapter) -> Int = { it.lastPageRead },
): ReadTarget {
    val start = ReadTarget(group.chapters.first(), ReadKind.REREAD)
    if (group.read == group.total) return start
    val done = group.chapters.filter(isRead).mapTo(HashSet()) { it.chapterNumber }
    val chapter = group.chapters.firstOrNull { !isRead(it) && !(it.isNumbered && it.chapterNumber in done) }
        ?: return start
    val started = group.read > 0 || lastPageRead(chapter) > 0
    return ReadTarget(chapter, if (started) ReadKind.CONTINUE else ReadKind.START)
}
