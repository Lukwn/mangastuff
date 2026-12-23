package com.lukwn.lectormanga.ui.covers

import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

// How a picture is framed as a 2:3 cover. Pure, so that the preview and the export agree.
// Mirror of web/src/features/covers/framing.ts: change both together.

data class FrameSize(val width: Int, val height: Int)

data class FrameRect(val x: Double, val y: Double, val width: Double, val height: Double)

data class Framing(
    /** 1 = as much of the picture as a 2:3 frame holds. */
    val zoom: Double,
    /** Where the frame sits in what is left over of the picture, from 0 to 1. */
    val x: Double,
    val y: Double,
)

const val MIN_ZOOM = 1.0
const val MAX_ZOOM = 3.0
val CENTRED = Framing(zoom = 1.0, x = 0.5, y = 0.5)

/** The largest cover kept: 1000 × 1500, in units of 2 × 3 pixels. */
private const val MAX_UNITS = 500

fun zoomTo(framing: Framing, zoom: Double): Framing = framing.copy(zoom = zoom.coerceIn(MIN_ZOOM, MAX_ZOOM))

/** The part of the picture inside the frame, in its own pixels. */
fun sourceRect(image: FrameSize, framing: Framing): FrameRect {
    val width = min(image.width.toDouble(), image.height * 2.0 / 3) / framing.zoom
    val height = width * 1.5
    return FrameRect((image.width - width) * framing.x, (image.height - height) * framing.y, width, height)
}

/**
 * The framing after dragging the picture [dx], [dy] pixels of a frame [frameWidth] wide. An axis
 * with nothing left over does not move.
 */
fun drag(framing: Framing, image: FrameSize, dx: Double, dy: Double, frameWidth: Double): Framing {
    val rect = sourceRect(image, framing)
    val scale = rect.width / frameWidth
    fun moved(position: Double, delta: Double, room: Double) =
        if (room > 0.5) (position - delta * scale / room).coerceIn(0.0, 1.0) else position
    return framing.copy(
        x = moved(framing.x, dx, image.width - rect.width),
        y = moved(framing.y, dy, image.height - rect.height),
    )
}

/** Size of the cover to keep: 2:3, never larger than what is framed. */
fun exportSize(image: FrameSize, framing: Framing): FrameSize {
    val rect = sourceRect(image, framing)
    val units = max(1, min(MAX_UNITS, floor(min(rect.width / 2, rect.height / 3) + 1e-6).toInt()))
    return FrameSize(units * 2, units * 3)
}
