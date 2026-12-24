package com.lukwn.lectormanga.ui.common

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.Drawable
import kotlin.math.pow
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

/** Least contrast with the page colour that black ink needs to be seen on a paper. */
const val INK_CONTRAST = 3.5

/** What small black text needs. */
const val TEXT_CONTRAST = 4.5

/** #0b0b0b, the colour of the page. */
private val GROUND = opaque(11, 11, 11)

/** Same hue as the tone, but light enough for black ink to stand out from it. */
fun paperOf(tone: Int, minContrast: Double = INK_CONTRAST): Int {
    fun standsOut(colour: Int) = contrast(colour, GROUND) >= minContrast
    if (standsOut(tone)) return tone or (0xFF shl 24)
    val channels = intArrayOf(tone shr 16 and 0xFF, tone shr 8 and 0xFF, tone and 0xFF)
    val most = 255.0 / maxOf(channels.max(), 1)
    fun colour(of: (Int) -> Double) = opaque(of(channels[0]).roundToInt(), of(channels[1]).roundToInt(), of(channels[2]).roundToInt())
    fun scaled(amount: Double) = colour { it * (1 + (most - 1) * amount) }

    /** The colour at the smallest amount, from 0 to 1, that already stands out. */
    fun leastAmount(at: (Double) -> Int): Int {
        var low = 0.0
        var high = 1.0
        repeat(16) {
            val middle = (low + high) / 2
            if (standsOut(at(middle))) high = middle else low = middle
        }
        return at(high)
    }
    if (standsOut(scaled(1.0))) return leastAmount(::scaled)
    // As bright as its hue gets and still too dark: towards white.
    return leastAmount { amount ->
        colour {
            val brightest = (it * most).roundToInt()
            brightest + (255 - brightest) * amount
        }
    }
}

fun contrast(a: Int, b: Int): Double {
    fun linear(channel: Int): Double {
        val value = channel / 255.0
        return if (value <= 0.04045) value / 12.92 else ((value + 0.055) / 1.055).pow(2.4)
    }
    fun luminance(colour: Int) = 0.2126 * linear(colour shr 16 and 0xFF) +
        0.7152 * linear(colour shr 8 and 0xFF) + 0.0722 * linear(colour and 0xFF)
    val (dark, light) = listOf(luminance(a), luminance(b)).sorted()
    return (light + 0.05) / (dark + 0.05)
}

/** Factor on the lightness of a cover, so that a dark one does not print as a black block. */
fun printExposure(pixels: IntArray): Float {
    val mean = pixels.map {
        (0.3 * (it shr 16 and 0xFF) + 0.59 * (it shr 8 and 0xFF) + 0.11 * (it and 0xFF)) / 255
    }.average().takeUnless { it.isNaN() } ?: 0.0
    return (((0.6 / maxOf(mean, 0.001)).coerceIn(1.0, 1.6)) * 100).roundToInt() / 100f
}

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
