package com.lukwn.lectormanga.ui.common

// Mirrors web/src/lib/ink.ts: change both together.

/** Width the radii are meant for. */
const val INK_REFERENCE_WIDTH = 1000

/** Blur that hides the JPEG blocks of an enlarged image. */
private const val SMOOTH_RADIUS = 1

/** How far the surroundings of a pixel reach. */
private const val SURROUNDINGS_RADIUS = 20
private const val PASSES = 3

// Ink goes to what is darker than its surroundings, or simply dark. The steep slope keeps the
// edges clean at any size.
private const val SLOPE = 10f
private const val SURROUNDINGS_WEIGHT = 7.5f
private const val THRESHOLD = 0.5f

/**
 * The ink of an image printed in one colour: how opaque it is at each pixel, as bytes. [pixels]
 * are ARGB; [exposure] brightens the image first and [scale] shrinks the radii with a smaller image.
 */
fun inkIn(pixels: IntArray, width: Int, height: Int, exposure: Float, scale: Float = 1f): ByteArray {
    val size = width * height
    val smooth = FloatArray(size) { at ->
        val pixel = pixels[at]
        val light = 0.3f * (pixel shr 16 and 0xFF) + 0.59f * (pixel shr 8 and 0xFF) + 0.11f * (pixel and 0xFF)
        minOf(1f, light / 255 * exposure)
    }
    val scratch = FloatArray(size)
    fun radius(reference: Int) = maxOf(1, Math.round(reference * scale))
    blur(smooth, scratch, width, height, radius(SMOOTH_RADIUS))
    val surroundings = smooth.copyOf()
    blur(surroundings, scratch, width, height, radius(SURROUNDINGS_RADIUS))
    return ByteArray(size) { at ->
        val ink = 1 - (SLOPE * smooth[at] - SURROUNDINGS_WEIGHT * surroundings[at] - THRESHOLD)
        Math.round(255 * ink.coerceIn(0f, 1f)).toByte()
    }
}

private fun blur(values: FloatArray, scratch: FloatArray, width: Int, height: Int, radius: Int) {
    repeat(PASSES) {
        blurRows(values, scratch, width, height, radius)
        blurColumns(scratch, values, width, height, radius)
    }
}

/** Box blur of [from] into [to] along the rows, with a running sum and the edges clamped. */
private fun blurRows(from: FloatArray, to: FloatArray, width: Int, height: Int, radius: Int) {
    val last = width - 1
    val scale = 1f / (2 * radius + 1)
    for (row in 0 until width * height step width) {
        var sum = 0f
        for (x in -radius..radius) sum += from[row + x.coerceIn(0, last)]
        for (x in 0 until width) {
            to[row + x] = sum * scale
            sum += from[row + minOf(last, x + radius + 1)] - from[row + maxOf(0, x - radius)]
        }
    }
}

/** The same down the columns, going row by row so that memory is read in order. */
private fun blurColumns(from: FloatArray, to: FloatArray, width: Int, height: Int, radius: Int) {
    val last = height - 1
    val scale = 1f / (2 * radius + 1)
    val sums = DoubleArray(width)
    for (y in -radius..radius) {
        val row = y.coerceIn(0, last) * width
        for (x in 0 until width) sums[x] += from[row + x].toDouble()
    }
    for (y in 0 until height) {
        val row = y * width
        val entering = minOf(last, y + radius + 1) * width
        val leaving = maxOf(0, y - radius) * width
        for (x in 0 until width) {
            to[row + x] = (sums[x] * scale).toFloat()
            sums[x] += (from[entering + x] - from[leaving + x]).toDouble()
        }
    }
}
