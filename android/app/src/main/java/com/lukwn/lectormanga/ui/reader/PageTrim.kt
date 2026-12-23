package com.lukwn.lectormanga.ui.reader

import com.lukwn.lectormanga.data.clips.Area
import com.lukwn.lectormanga.ui.reader.clipping.PageRegion
import com.lukwn.lectormanga.ui.reader.clipping.Pixels
import com.lukwn.lectormanga.ui.reader.clipping.WHOLE_PAGE
import java.io.File
import kotlin.math.floor
import kotlin.coroutines.cancellation.CancellationException

// The web has the same in `page-trim.ts`: change both.

/** How much is cut from each side of a page, as fractions of its size. */
data class Insets(val top: Float, val right: Float, val bottom: Float, val left: Float) {
    /** The part of the page that is left. */
    val area: Area get() = if (this == NO_TRIM) WHOLE_PAGE else Area(left, top, 1f - left - right, 1f - top - bottom)
}

val NO_TRIM = Insets(0f, 0f, 0f, 0f)

/** The pages are analysed at this width. */
private const val ANALYSIS_WIDTH = 400

/** White paper: ink is darker than these, weak and strong. */
private const val WHITE_WEAK = 222
private const val WHITE_STRONG = 160
/** Black paper: ink is lighter than these. */
private const val BLACK_WEAK = 26
private const val BLACK_STRONG = 90

/** Weak pixels a line may have and still be margin: specks of the scan. */
private const val SPECKS = 0.004
/** Margins on opposite sides adding up to more than this mean a nearly empty page. */
private const val EMPTY = 0.5f
/** A hair of paper is left. */
private const val HAIR = 0.006f
private const val LEAST = 0.012f
private const val MOST = 0.15f

/** The empty paper around the drawing of a whole page, white or black. */
fun findMargins(pixels: Pixels): Insets {
    val width = pixels.width
    val height = pixels.height

    /** Lines of paper from an edge. [at] gives the pixel `i` of the line `line`, counted from that edge. */
    fun paper(lines: Int, length: Int, white: Boolean, at: (line: Int, i: Int) -> Int): Int {
        val allowed = floor(length * SPECKS).toInt()
        for (line in 0 until lines) {
            var weak = 0
            for (i in 0 until length) {
                val color = pixels.argb[at(line, i)]
                val r = color shr 16 and 0xff
                val g = color shr 8 and 0xff
                val b = color and 0xff
                val ink = if (white) minOf(r, g, b) else maxOf(r, g, b)
                if (if (white) ink <= WHITE_STRONG else ink >= BLACK_STRONG) return line
                if (if (white) ink <= WHITE_WEAK else ink >= BLACK_WEAK) {
                    if (++weak > allowed) return line
                }
            }
        }
        return lines
    }

    fun margin(lines: Int, length: Int, at: (line: Int, i: Int) -> Int): Float =
        maxOf(paper(lines, length, true, at), paper(lines, length, false, at)).toFloat() / lines

    val top = margin(height, width) { line, i -> line * width + i }
    val bottom = margin(height, width) { line, i -> (height - 1 - line) * width + i }
    val left = margin(width, height) { line, i -> i * width + line }
    val right = margin(width, height) { line, i -> i * width + width - 1 - line }
    if (left + right > EMPTY || top + bottom > EMPTY) return NO_TRIM

    fun cut(margin: Float): Float {
        val value = margin - HAIR
        return if (value < LEAST) 0f else minOf(value, MOST)
    }
    return Insets(cut(top), cut(right), cut(bottom), cut(left))
}

/**
 * The two pages of a spread, as they are on screen: both lose the same, so that a drawing that
 * crosses the gutter stays aligned.
 */
fun pairMargins(left: Insets, right: Insets): Pair<Insets, Insets> {
    val top = minOf(left.top, right.top)
    val bottom = minOf(left.bottom, right.bottom)
    val outer = minOf(left.left, right.right)
    val inner = minOf(left.right, right.left)
    return Insets(top, inner, bottom, outer) to Insets(top, outer, bottom, inner)
}

/**
 * The margins of a page file, from a small copy of it. None if it cannot be read, or if it can
 * only be decoded whole: then the reader cannot show a part of it either.
 */
fun measureMargins(file: File): Insets = try {
    PageRegion.open(file).use { page ->
        if (!page.tiles) return NO_TRIM
        val bitmap = page.decode(WHOLE_PAGE, ANALYSIS_WIDTH, Int.MAX_VALUE)
        val argb = IntArray(bitmap.width * bitmap.height)
        bitmap.getPixels(argb, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
        findMargins(Pixels(argb, bitmap.width, bitmap.height)).also { bitmap.recycle() }
    }
} catch (e: CancellationException) {
    throw e
} catch (_: Throwable) {
    // Also without memory for it.
    NO_TRIM
}
