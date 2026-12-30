package com.lukwn.lectormanga.ui.reader

// The web has the same rule in `wide-zoom.ts`: change both.

/** A wide page is worth zooming into only if it gets clearly bigger. */
private const val MIN_GAIN = 1.25f

/** Scale at which a page is seen whole. */
internal fun wholeScale(viewWidth: Float, viewHeight: Float, width: Float, height: Float): Float =
    minOf(viewWidth / width, viewHeight / height)

/** Scale at which half of a wide page fills the screen without being cut; null if the page is better left whole. */
internal fun halfPageScale(viewWidth: Float, viewHeight: Float, width: Float, height: Float, maxScale: Float): Float? {
    if (viewWidth <= 0f || viewHeight <= 0f || height <= 0f || width <= height) return null
    val scale = minOf(viewHeight / height, 2 * viewWidth / width, maxScale)
    return scale.takeIf { it >= wholeScale(viewWidth, viewHeight, width, height) * MIN_GAIN }
}
