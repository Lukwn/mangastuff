package com.lukwn.lectormanga.ui.reader.clipping

import com.lukwn.lectormanga.data.clips.Area
import kotlin.math.abs
import kotlin.math.hypot

// The web has the same in `clip-area.ts`: change both.

data class Point(val x: Float, val y: Float)

data class Size(val width: Float, val height: Float)

/** Which edges of an area a handle moves. */
enum class Handle { NW, N, NE, E, SE, S, SW, W }

val WHOLE_PAGE = Area(0f, 0f, 1f, 1f)

/** A finger aiming at a panel often lands on the gutter next to it. */
private const val REACH = 0.04f

// Not coerceIn, which throws when the bounds cross over.
private fun clamp(value: Float, min: Float, max: Float) = minOf(maxOf(value, min), max)

fun clampPoint(point: Point, bounds: Area = WHOLE_PAGE) = Point(
    clamp(point.x, bounds.x, bounds.x + bounds.width),
    clamp(point.y, bounds.y, bounds.y + bounds.height),
)

fun contains(area: Area, point: Point): Boolean =
    point.x >= area.x && point.x <= area.x + area.width && point.y >= area.y && point.y <= area.y + area.height

/** The smallest panel under a point (panels can sit inside one another), or the closest one within reach. */
fun panelAt(panels: List<Area>, point: Point): Area? {
    panels.filter { contains(it, point) }.minByOrNull { it.width * it.height }?.let { return it }
    var best: Area? = null
    var closest = REACH
    for (panel in panels) {
        val edge = clampPoint(point, panel)
        val distance = hypot(point.x - edge.x, point.y - edge.y)
        if (distance <= closest) {
            closest = distance
            best = panel
        }
    }
    return best
}

/** The rectangle dragged from one point to another, at least [min] and inside [bounds]. */
fun drawArea(from: Point, to: Point, min: Size, bounds: Area = WHOLE_PAGE): Area {
    val a = clampPoint(from, bounds)
    val b = clampPoint(to, bounds)
    val width = minOf(maxOf(abs(b.x - a.x), min.width), bounds.width)
    val height = minOf(maxOf(abs(b.y - a.y), min.height), bounds.height)
    return Area(
        x = clamp(minOf(a.x, b.x), bounds.x, bounds.x + bounds.width - width),
        y = clamp(minOf(a.y, b.y), bounds.y, bounds.y + bounds.height - height),
        width = width,
        height = height,
    )
}

fun moveArea(area: Area, dx: Float, dy: Float, bounds: Area = WHOLE_PAGE): Area = area.copy(
    x = clamp(area.x + dx, bounds.x, maxOf(bounds.x, bounds.x + bounds.width - area.width)),
    y = clamp(area.y + dy, bounds.y, maxOf(bounds.y, bounds.y + bounds.height - area.height)),
)

fun resizeArea(area: Area, handle: Handle, to: Point, min: Size, bounds: Area = WHOLE_PAGE): Area {
    val point = clampPoint(to, bounds)
    var left = area.x
    var top = area.y
    var right = area.x + area.width
    var bottom = area.y + area.height
    if ('W' in handle.name) left = maxOf(bounds.x, minOf(point.x, right - min.width))
    if ('E' in handle.name) right = minOf(bounds.x + bounds.width, maxOf(point.x, left + min.width))
    if ('N' in handle.name) top = maxOf(bounds.y, minOf(point.y, bottom - min.height))
    if ('S' in handle.name) bottom = minOf(bounds.y + bounds.height, maxOf(point.y, top + min.height))
    return Area(left, top, right - left, bottom - top)
}
