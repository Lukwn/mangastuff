package com.lukwn.lectormanga.ui.reader.clipping

import com.lukwn.lectormanga.data.clips.Area

// The web has the same in `stage-layout.ts`: change both. Here the units are screen pixels.

/** A rectangle on screen. */
data class ScreenRect(val left: Float, val top: Float, val width: Float, val height: Float)

/** Taller than this (height / width), a cascade page is a webtoon strip. */
private const val STRIP_RATIO = 2.2f

/** Around what is visible of a strip, this much of the viewport is also analysed. */
private const val STRIP_MARGIN = 0.5f

const val STAGE_PADDING_DP = 16
const val STAGE_SIDE_PADDING_DP = 8

/** A page on screen, as the reading view draws it. */
interface SourcePage {
    /** Where the picture itself is (not its letterbox). */
    val rect: ScreenRect
    val natural: Size

    /** Scrolled continuously: a tall one stays where it is. */
    val cascade: Boolean
}

data class Placement<T : SourcePage>(
    val page: T,
    /** Where the overlay draws it. */
    val to: ScreenRect,
    /** Part of the page that is analysed and can be selected. */
    val bounds: Area,
    /** What «the whole page» means here: all of it, or what was visible of a strip. */
    val whole: Area,
    val strip: Boolean,
)

private fun isStrip(page: SourcePage) = page.cascade && page.natural.height / page.natural.width > STRIP_RATIO

fun visibleSurface(rect: ScreenRect, viewport: Size): Float {
    val across = minOf(rect.left + rect.width, viewport.width) - maxOf(rect.left, 0f)
    val down = minOf(rect.top + rect.height, viewport.height) - maxOf(rect.top, 0f)
    return maxOf(0f, across) * maxOf(0f, down)
}

/** The visible part of a strip, plus [margin] viewports on each side. */
private fun visiblePart(rect: ScreenRect, viewport: Size, margin: Float): Area {
    val from = maxOf(0f, -rect.top - viewport.height * margin) / rect.height
    val to = minOf(rect.height, viewport.height * (1 + margin) - rect.top) / rect.height
    return Area(0f, from, 1f, maxOf(0f, to - from))
}

/**
 * Pages are fitted whole inside [stage], keeping their places relative to each other (in
 * cascade, only the one that fills most of the screen). Strips stay where they are.
 * [padding] and [sidePadding] are [STAGE_PADDING_DP] and [STAGE_SIDE_PADDING_DP] in pixels.
 */
fun <T : SourcePage> placePages(
    pages: List<T>,
    stage: ScreenRect,
    viewport: Size,
    padding: Float,
    sidePadding: Float,
): List<Placement<T>> {
    val visible = pages.filter { visibleSurface(it.rect, viewport) > 0 }
    val main = visible.sortedByDescending { visibleSurface(it.rect, viewport) }.firstOrNull() ?: return emptyList()

    if (isStrip(main)) {
        return visible.map {
            Placement(
                page = it,
                to = it.rect,
                bounds = visiblePart(it.rect, viewport, STRIP_MARGIN),
                whole = visiblePart(it.rect, viewport, 0f),
                strip = true,
            )
        }
    }

    val chosen = if (main.cascade) listOf(main) else visible
    val left = chosen.minOf { it.rect.left }
    val top = chosen.minOf { it.rect.top }
    val width = chosen.maxOf { it.rect.left + it.rect.width } - left
    val height = chosen.maxOf { it.rect.top + it.rect.height } - top
    val scale = minOf(1f, (stage.width - 2 * sidePadding) / width, (stage.height - 2 * padding) / height)
    val x = stage.left + (stage.width - width * scale) / 2
    val y = stage.top + (stage.height - height * scale) / 2
    return chosen.map {
        Placement(
            page = it,
            to = ScreenRect(
                left = x + (it.rect.left - left) * scale,
                top = y + (it.rect.top - top) * scale,
                width = it.rect.width * scale,
                height = it.rect.height * scale,
            ),
            bounds = WHOLE_PAGE,
            whole = WHOLE_PAGE,
            strip = false,
        )
    }
}
