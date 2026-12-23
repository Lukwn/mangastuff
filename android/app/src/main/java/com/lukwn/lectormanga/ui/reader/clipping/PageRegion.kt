package com.lukwn.lectormanga.ui.reader.clipping

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapRegionDecoder
import android.graphics.Rect
import android.os.Build
import com.lukwn.lectormanga.data.clips.Area
import java.io.ByteArrayOutputStream
import java.io.Closeable
import java.io.File
import java.io.IOException
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * A page file that stays readable after the reader deletes it: the region decoder keeps it open,
 * and what that cannot read (GIF, AVIF) is held in memory.
 */
class PageRegion private constructor(
    private val decoder: BitmapRegionDecoder?,
    private val bytes: ByteArray?,
    val width: Int,
    val height: Int,
) : Closeable {

    /** Whether a part can be decoded on its own. */
    val tiles: Boolean get() = decoder != null

    /** Only [area] of the page, scaled down (never up) to fit the limits. Never more than that in memory. */
    fun decode(area: Area, maxWidth: Int, maxHeight: Int, maxPixels: Int = Int.MAX_VALUE): Bitmap {
        val left = (area.x * width).roundToInt().coerceIn(0, width - 1)
        val top = (area.y * height).roundToInt().coerceIn(0, height - 1)
        val region = Rect(
            left,
            top,
            ((area.x + area.width) * width).roundToInt().coerceIn(left + 1, width),
            ((area.y + area.height) * height).roundToInt().coerceIn(top + 1, height),
        )
        val scale = minOf(
            1.0,
            maxWidth.toDouble() / region.width(),
            maxHeight.toDouble() / region.height(),
            sqrt(maxPixels.toDouble() / (region.width().toDouble() * region.height())),
        )
        val targetWidth = (region.width() * scale).roundToInt().coerceAtLeast(1)
        val targetHeight = (region.height() * scale).roundToInt().coerceAtLeast(1)

        // Sampling skips pixels in some formats: it stops at twice the size and filtering does the rest.
        var sample = 1
        while (region.width() / (sample * 2) >= targetWidth * 2) sample *= 2
        var bitmap = read(region, sample)
        // By halves, so that thin lines are not lost.
        while (bitmap.width > targetWidth * 2) {
            bitmap = bitmap.scaledTo(bitmap.width / 2, (bitmap.height / 2).coerceAtLeast(1))
        }
        return bitmap.scaledTo(targetWidth, targetHeight)
    }

    private fun read(region: Rect, sample: Int): Bitmap {
        val options = BitmapFactory.Options().apply {
            inSampleSize = sample
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        if (decoder != null) return decoder.decodeRegion(region, options) ?: throw IOException("Unreadable page")
        val data = bytes ?: throw IOException("Unreadable page")
        val whole = BitmapFactory.decodeByteArray(data, 0, data.size, options) ?: throw IOException("Unreadable page")
        val part = Bitmap.createBitmap(
            whole,
            (region.left / sample).coerceAtMost(whole.width - 1),
            (region.top / sample).coerceAtMost(whole.height - 1),
            (region.width() / sample).coerceIn(1, whole.width - region.left / sample),
            (region.height() / sample).coerceIn(1, whole.height - region.top / sample),
        )
        if (part !== whole) whole.recycle()
        return part
    }

    private fun Bitmap.scaledTo(width: Int, height: Int): Bitmap {
        val scaled = Bitmap.createScaledBitmap(this, width, height, true)
        if (scaled !== this) recycle()
        return scaled
    }

    override fun close() {
        decoder?.recycle()
    }

    companion object {
        fun open(file: File): PageRegion {
            val decoder = runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    BitmapRegionDecoder.newInstance(file.absolutePath)
                } else {
                    @Suppress("DEPRECATION")
                    BitmapRegionDecoder.newInstance(file.absolutePath, false)
                }
            }.getOrNull()
            if (decoder != null) return PageRegion(decoder, null, decoder.width, decoder.height)
            val bytes = file.readBytes()
            val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
            if (options.outWidth <= 0 || options.outHeight <= 0) throw IOException("Unreadable page")
            return PageRegion(null, bytes, options.outWidth, options.outHeight)
        }
    }
}

private const val FLOOD_WIDTH = 480
private const val FINE_WIDTH = 800
/** Ceiling for the large copy: a webtoon strip must not allocate hundreds of megabytes. */
private const val MAX_PIXELS = 1_600_000

/** Panels inside [bounds] of a page, in fractions of the whole page. The web: `analyse-panels.ts`. */
fun analysePanels(page: PageRegion, bounds: Area): List<Area> {
    fun pixels(maxWidth: Int): Pixels {
        val bitmap = page.decode(bounds, maxWidth, Int.MAX_VALUE, MAX_PIXELS)
        val argb = IntArray(bitmap.width * bitmap.height)
        bitmap.getPixels(argb, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
        return Pixels(argb, bitmap.width, bitmap.height).also { bitmap.recycle() }
    }
    val fine = pixels(FINE_WIDTH)
    val flood = if (fine.width <= FLOOD_WIDTH) fine else pixels(FLOOD_WIDTH)
    return findPanels(flood, fine).map {
        Area(
            x = bounds.x + it.x * bounds.width,
            y = bounds.y + it.y * bounds.height,
            width = it.width * bounds.width,
            height = it.height * bounds.height,
        )
    }
}

private const val MAX_SIDE = 2400
private const val QUALITY = 92
/** What the storage service takes. */
private const val MAX_BYTES = 4_000_000

class CutImage(val bytes: ByteArray, val width: Int, val height: Int)

/** The chosen part of a page at its full resolution, as WebP. The web: `cut-image.ts`. */
fun cutImage(page: PageRegion, area: Area): CutImage =
    encodeWebp(page.decode(area, MAX_SIDE, MAX_SIDE), MAX_BYTES)

/** As WebP of at most [maxBytes], made smaller until it fits. Recycles [source]. */
fun encodeWebp(source: Bitmap, maxBytes: Int): CutImage {
    var bitmap = source
    val format = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        Bitmap.CompressFormat.WEBP_LOSSY
    } else {
        @Suppress("DEPRECATION")
        Bitmap.CompressFormat.WEBP
    }
    while (true) {
        val output = ByteArrayOutputStream()
        if (!bitmap.compress(format, QUALITY, output)) throw IOException("Could not encode the image")
        if (output.size() <= maxBytes || maxOf(bitmap.width, bitmap.height) < 400) {
            return CutImage(output.toByteArray(), bitmap.width, bitmap.height).also { bitmap.recycle() }
        }
        val smaller = Bitmap.createScaledBitmap(
            bitmap,
            (bitmap.width * 0.75f).roundToInt(),
            (bitmap.height * 0.75f).roundToInt(),
            true,
        )
        bitmap.recycle()
        bitmap = smaller
    }
}
