package com.lukwn.lectormanga.ui.covers

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.File
import java.io.IOException
import kotlin.math.max

/** No side of what is shown is larger than this. */
private const val MAX_SHOWN_SIDE = 1600

/** How much to sample a picture down so that what a frame [frameWidth] pixels wide shows stays sharp. */
fun sampleFor(image: FrameSize, frameWidth: Int, zoom: Double): Int {
    var sample = 1
    while (max(image.width, image.height) / sample > MAX_SHOWN_SIDE) sample *= 2
    fun shownWidth(sample: Int) =
        sourceRect(FrameSize(max(1, image.width / sample), max(1, image.height / sample)), Framing(zoom, 0.5, 0.5)).width
    while (shownWidth(sample * 2) >= frameWidth) sample *= 2
    return sample
}

fun pictureSize(file: File): FrameSize {
    val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.path, options)
    if (options.outWidth <= 0 || options.outHeight <= 0) throw IOException("Unreadable picture")
    return FrameSize(options.outWidth, options.outHeight)
}

fun decodePicture(file: File, sample: Int): Bitmap {
    val options = BitmapFactory.Options().apply { inSampleSize = sample }
    return BitmapFactory.decodeFile(file.path, options) ?: throw IOException("Unreadable picture")
}
