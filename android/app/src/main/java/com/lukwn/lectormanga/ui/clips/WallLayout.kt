package com.lukwn.lectormanga.ui.clips

// The web has the same in `wall-layout.ts`: change both. Widths and heights are in dp.

data class WallBox<T>(val item: T, val width: Float)

data class WallRow<T>(val height: Float, val boxes: List<WallBox<T>>)

private const val PHONE_WIDTH = 640f

/** Row heights take turns, so that the wall does not read as a grid. */
private val PHONE_RHYTHM = floatArrayOf(1.35f, 0.8f, 1.05f, 0.7f)
private val RHYTHM = floatArrayOf(1.3f, 0.85f, 1.1f, 0.75f, 1f)

/** Between two clippings and between two rows. */
fun wallGap(width: Float): Float = if (width < PHONE_WIDTH) 5f else 8f

/**
 * Justified rows: every clipping keeps its own proportions ([ratio] = width / height) and each
 * row fills the width. The last row is not stretched.
 */
fun <T> layoutWall(items: List<T>, width: Float, ratio: (T) -> Float): List<WallRow<T>> {
    if (width <= 0) return emptyList()
    val phone = width < PHONE_WIDTH
    val gap = wallGap(width)
    val base = if (phone) 190f else minOf(360f, width * 0.26f)
    val rhythm = if (phone) PHONE_RHYTHM else RHYTHM

    val rows = ArrayList<WallRow<T>>()
    var row = ArrayList<T>()
    var ratios = 0f
    fun fillHeight() = (width - gap * (row.size - 1)) / ratios
    fun place(height: Float) {
        rows += WallRow(height, row.map { WallBox(it, ratio(it) * height) })
        row = ArrayList()
        ratios = 0f
    }

    for (item in items) {
        row.add(item)
        ratios += ratio(item)
        val height = fillHeight()
        if (height <= base * rhythm[rows.size % rhythm.size] * 1.12f) place(height)
    }
    if (row.isNotEmpty()) place(minOf(fillHeight(), base * 1.15f))
    return rows
}
