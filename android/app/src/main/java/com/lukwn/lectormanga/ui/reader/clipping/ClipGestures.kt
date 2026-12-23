package com.lukwn.lectormanga.ui.reader.clipping

import com.lukwn.lectormanga.data.clips.Area
import kotlin.math.abs
import kotlin.math.hypot

/** Where a page is drawn and which part of it can be selected. */
class StageFrame(val to: ScreenRect, val bounds: Area)

enum class SelectionKind { PANEL, OWN, WHOLE }

/** [page] is the position in the list of frames; [snap] when it was chosen with a tap, to glide there. */
data class Selection(val page: Int, val area: Area, val kind: SelectionKind, val snap: Boolean)

fun ScreenRect.part(area: Area) =
    ScreenRect(left + area.x * width, top + area.y * height, area.width * width, area.height * height)

fun ScreenRect.fraction(x: Float, y: Float) = Point((x - left) / width, (y - top) / height)

fun Handle.on(rect: ScreenRect): Point = Point(
    x = rect.left + rect.width * if ('W' in name) 0f else if ('E' in name) 1f else 0.5f,
    y = rect.top + rect.height * if ('N' in name) 0f else if ('S' in name) 1f else 0.5f,
)

/**
 * One finger over the pages, as `onPointerDown/Move/Up` of `clip-overlay.tsx`: a handle resizes,
 * inside the selection moves it, outside draws one, and a tap takes the panel under it.
 * Distances are in screen pixels.
 */
class ClipGestures(private val slop: Float, private val handleReach: Float, private val minSize: Float) {
    var frames: List<StageFrame> = emptyList()
    var panels: Map<Int, List<Area>> = emptyMap()
    var selection: Selection? = null

    private class Drag(
        val page: Int,
        val startX: Float,
        val startY: Float,
        val from: Point,
        val handle: Handle?,
        /** The selection when the drag began, if it moves or resizes it. */
        val origin: Area?,
        var moved: Boolean = false,
    )

    private var drag: Drag? = null

    fun down(x: Float, y: Float) {
        drag = null
        val selected = selection
        val rect = selected?.let { frames[it.page].to.part(it.area) }
        val handle = rect?.let { handleAt(it, x, y) }
        val onSelection = rect != null && (handle != null || inside(rect, x, y))
        val page = if (onSelection) {
            selected!!.page
        } else {
            frames.indices.firstOrNull { contains(frames[it].bounds, frames[it].to.fraction(x, y)) } ?: return
        }
        drag = Drag(page, x, y, frames[page].to.fraction(x, y), handle, if (onSelection) selected!!.area else null)
    }

    fun move(x: Float, y: Float) {
        val current = drag ?: return
        if (!current.moved && hypot(x - current.startX, y - current.startY) < slop) return
        current.moved = true
        val frame = frames[current.page]
        val to = frame.to.fraction(x, y)
        val min = Size(minSize / frame.to.width, minSize / frame.to.height)
        val origin = current.origin
        val area = when {
            origin != null && current.handle != null -> resizeArea(origin, current.handle, to, min, frame.bounds)
            origin != null -> moveArea(origin, to.x - current.from.x, to.y - current.from.y, frame.bounds)
            else -> drawArea(current.from, to, min, frame.bounds)
        }
        selection = Selection(current.page, area, SelectionKind.OWN, snap = false)
    }

    fun up() {
        val current = drag ?: return
        drag = null
        if (current.moved || current.handle != null) return
        val frame = frames[current.page]
        val panel = panelAt(panels[current.page].orEmpty(), clampPoint(current.from, frame.bounds)) ?: return
        val origin = current.origin
        // A tap inside the selection only picks a panel clearly smaller than it.
        if (origin == null || panel.width * panel.height < origin.width * origin.height * 0.9f) {
            selection = Selection(current.page, panel, SelectionKind.PANEL, snap = true)
        }
    }

    fun cancel() {
        drag = null
    }

    private fun inside(rect: ScreenRect, x: Float, y: Float) =
        x >= rect.left && x <= rect.left + rect.width && y >= rect.top && y <= rect.top + rect.height

    private fun handleAt(rect: ScreenRect, x: Float, y: Float): Handle? {
        // The middle always moves, however small the selection.
        val middle = ScreenRect(rect.left + rect.width / 4, rect.top + rect.height / 4, rect.width / 2, rect.height / 2)
        if (inside(middle, x, y)) return null
        return Handle.entries
            .filter { val at = it.on(rect); abs(x - at.x) <= handleReach && abs(y - at.y) <= handleReach }
            .minByOrNull { val at = it.on(rect); hypot(x - at.x, y - at.y) }
    }
}
