package com.lukwn.lectormanga.ui.common

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.Drawable
import kotlin.math.roundToInt
import kotlin.math.sqrt

// Mirrors web/src/lib/cover-tone.ts: change both together.

/**
 * Colour that a cover would have on its spine: the one that fills most of it, favouring
 * the vivid ones. [pixels] are ARGB; the result is opaque.
 */
fun pickTone(pixels: IntArray): Int {
    class Bucket(var r: Int = 0, var g: Int = 0, var b: Int = 0, var count: Int = 0)

    val buckets = LinkedHashMap<Int, Bucket>()
    for (pixel in pixels) {
        val r = pixel shr 16 and 0xFF
        val g = pixel shr 8 and 0xFF
        val b = pixel and 0xFF
        val bucket = buckets.getOrPut(((r shr 5) shl 6) or ((g shr 5) shl 3) or (b shr 5)) { Bucket() }
        bucket.r += r
        bucket.g += g
        bucket.b += b
        bucket.count++
    }
    var best = opaque(58, 58, 58)
    var bestScore = 0.0
    for (bucket in buckets.values) {
        val r = (bucket.r / bucket.count.toDouble()).roundToInt()
        val g = (bucket.g / bucket.count.toDouble()).roundToInt()
        val b = (bucket.b / bucket.count.toDouble()).roundToInt()
        // Saturation times value, which is how far apart its channels are.
        val vividness = (maxOf(r, g, b) - minOf(r, g, b)) / 255.0
        val score = sqrt(bucket.count.toDouble()) * (vividness + 0.12)
        if (score > bestScore) {
            best = opaque(r, g, b)
            bestScore = score
        }
    }
    return best
}

/** Whether dark letters read better than light ones on it. */
fun isLight(tone: Int): Boolean =
    0.3 * (tone shr 16 and 0xFF) + 0.59 * (tone shr 8 and 0xFF) + 0.11 * (tone and 0xFF) > 135

/** Tone of a cover already decoded in software; null if it cannot be drawn. */
fun coverTone(cover: Drawable): Int? {
    val small = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
    val bounds = cover.copyBounds()
    return try {
        cover.setBounds(0, 0, WIDTH, HEIGHT)
        cover.draw(Canvas(small))
        pickTone(IntArray(WIDTH * HEIGHT).also { small.getPixels(it, 0, WIDTH, 0, 0, WIDTH, HEIGHT) })
    } catch (e: IllegalArgumentException) {
        null // A hardware bitmap.
    } finally {
        cover.bounds = bounds
        small.recycle()
    }
}

private fun opaque(r: Int, g: Int, b: Int) = (0xFF shl 24) or (r shl 16) or (g shl 8) or b

private const val WIDTH = 40
private const val HEIGHT = 60
