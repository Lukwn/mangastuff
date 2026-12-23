package com.lukwn.lectormanga.ui.reader.clipping

import com.lukwn.lectormanga.data.clips.Area

/** ARGB pixels, as `Bitmap.getPixels` gives them. */
class Pixels(val argb: IntArray, val width: Int, val height: Int)

private class Box(val x: Double, val y: Double, val w: Double, val h: Double, val area: Double = 0.0)

/**
 * Panels of a page: the gutters are the background joined to the margins, and what it surrounds
 * are panels. [fine] is the same picture, larger, to look for lines too thin for [flood].
 * Tuned over real pages: flood at up to 480 px wide, fine at up to 800.
 * The web has the same in `find-panels.ts`: change both.
 */
fun findPanels(flood: Pixels, fine: Pixels = flood): List<Area> {
    val w = flood.width
    val h = flood.height
    val n = w * h
    var best = emptyList<Box>()
    val background = BooleanArray(n)
    for (white in booleanArrayOf(true, false)) {
        for (i in 0 until n) {
            val color = flood.argb[i]
            val r = color shr 16 and 0xff
            val g = color shr 8 and 0xff
            val b = color and 0xff
            background[i] = if (white) minOf(r, g, b) > 222 else maxOf(r, g, b) < 26
        }
        val panels = panelsOn(background, w, h)
        val covered = panels.sumOf { it.w * it.h }
        if (panels.size > best.size && covered > 0.45) best = panels
    }
    // A hair inside, so that the paper around it never shows.
    val tx = 1.6 / w
    val ty = 1.6 / h
    return best
        .flatMap { splitThin(fine, it) }
        .map { Area((it.x + tx).toFloat(), (it.y + ty).toFloat(), (it.w - 2 * tx).toFloat(), (it.h - 2 * ty).toFloat()) }
}

private fun panelsOn(background: BooleanArray, w: Int, h: Int): List<Box> {
    val n = w * h
    // Solid runs only: thin gaps in a drawing must not let the background in.
    val r = 1
    val core = BooleanArray(n)
    for (y in r until h - r) {
        for (x in r until w - r) {
            var solid = true
            var j = -r
            while (j <= r && solid) {
                for (i in -r..r) {
                    if (!background[(y + j) * w + x + i]) {
                        solid = false
                        break
                    }
                }
                j++
            }
            core[y * w + x] = solid
        }
    }

    val outside = BooleanArray(n)
    // Every pixel is pushed at most once in each of the two fills.
    val stack = IntArray(n)
    var top = 0
    fun flow(i: Int) {
        if (i in 0 until n && core[i] && !outside[i]) {
            outside[i] = true
            stack[top++] = i
        }
    }
    for (x in 0 until w) {
        flow(r * w + x)
        flow((h - 1 - r) * w + x)
    }
    for (y in 0 until h) {
        flow(y * w + r)
        flow(y * w + w - 1 - r)
    }
    while (top > 0) {
        val i = stack[--top]
        flow(i - 1)
        flow(i + 1)
        flow(i - w)
        flow(i + w)
    }

    val grown = BooleanArray(n)
    fun grow(i: Int) {
        if (i in 0 until n && background[i]) grown[i] = true
    }
    for (i in 0 until n) {
        if (!outside[i]) continue
        grow(i)
        grow(i - 1)
        grow(i + 1)
        grow(i - w)
        grow(i + w)
    }

    val seen = BooleanArray(n)
    val boxes = ArrayList<Box>()
    fun visit(i: Int) {
        if (!grown[i] && !seen[i]) {
            seen[i] = true
            stack[top++] = i
        }
    }
    for (start in 0 until n) {
        if (grown[start] || seen[start]) continue
        var x0 = w
        var y0 = h
        var x1 = 0
        var y1 = 0
        var area = 0
        visit(start)
        while (top > 0) {
            val i = stack[--top]
            val x = i % w
            val y = i / w
            area++
            if (x < x0) x0 = x
            if (x > x1) x1 = x
            if (y < y0) y0 = y
            if (y > y1) y1 = y
            if (x > 0) visit(i - 1)
            if (x < w - 1) visit(i + 1)
            if (y > 0) visit(i - w)
            if (y < h - 1) visit(i + w)
        }
        boxes += Box(
            x = x0.toDouble() / w,
            y = y0.toDouble() / h,
            w = (x1 - x0 + 1).toDouble() / w,
            h = (y1 - y0 + 1).toDouble() / h,
            area = area.toDouble() / n,
        )
    }

    val solid = boxes.filter { it.w > 0.12 && it.h > 0.05 && it.area > 0.012 && it.area / (it.w * it.h) > 0.3 }
    return solid.filter { box ->
        solid.none { other ->
            other !== box &&
                other.area > box.area &&
                box.x >= other.x - 0.01 &&
                box.y >= other.y - 0.01 &&
                box.x + box.w <= other.x + other.w + 0.01 &&
                box.y + box.h <= other.y + other.h + 0.01
        }
    }
}

/** Panels almost touching: a thin light line with an ink border on both sides, from edge to edge. */
private fun splitThin(fine: Pixels, box: Box, depth: Int = 0): List<Box> {
    val w = Math.round(box.w * fine.width).toInt()
    val h = Math.round(box.h * fine.height).toInt()
    if (depth > 2 || w < 60 || h < 40) return listOf(box)
    val region = sample(fine, box.x * fine.width, box.y * fine.height, w, h)

    for (across in booleanArrayOf(true, false)) {
        val length = if (across) w else h
        val run = if (across) h else w
        val light = FloatArray(length)
        val dark = FloatArray(length)
        val from = Math.round(run * 0.04).toInt()
        val to = run - from
        for (a in 0 until length) {
            var pale = 0
            var ink = 0
            for (b in from until to) {
                val value = region[if (across) b * w + a else a * w + b]
                if (value > 190) pale++
                if (value < 120) ink++
            }
            light[a] = (pale.toDouble() / (to - from)).toFloat()
            dark[a] = (ink.toDouble() / (to - from)).toFloat()
        }
        fun inkNear(a: Int, side: Int): Float {
            var most = 0f
            for (j in 1..5) {
                val at = a + side * j
                if (at in 0 until length) most = maxOf(most, dark[at])
            }
            return most
        }
        var a = Math.round(length * 0.12).toInt()
        while (a < length * 0.88) {
            if (light[a] > 0.93 && inkNear(a, -1) > 0.62 && inkNear(a, 1) > 0.62) {
                val t = a.toDouble() / length
                val one = if (across) Box(box.x, box.y, box.w * t, box.h) else Box(box.x, box.y, box.w, box.h * t)
                val two = if (across) {
                    Box(box.x + box.w * t, box.y, box.w * (1 - t), box.h)
                } else {
                    Box(box.x, box.y + box.h * t, box.w, box.h * (1 - t))
                }
                return splitThin(fine, one, depth + 1) + splitThin(fine, two, depth + 1)
            }
            a++
        }
    }
    return listOf(box)
}

/**
 * Brightness of a [width] × [height] window that may start between pixels, interpolated: thin
 * lines soften just as they did in the copies the thresholds were tuned on.
 */
private fun sample(pixels: Pixels, left: Double, top: Double, width: Int, height: Int): FloatArray {
    val out = FloatArray(width * height)
    fun value(x: Int, y: Int): Double {
        val color = pixels.argb[minOf(y, pixels.height - 1) * pixels.width + minOf(x, pixels.width - 1)]
        return ((color shr 16 and 0xff) + (color shr 8 and 0xff) + (color and 0xff)) / 3.0
    }
    val x0 = left.toInt()
    val y0 = top.toInt()
    val fx = left - x0
    val fy = top - y0
    for (y in 0 until height) {
        for (x in 0 until width) {
            val above = value(x0 + x, y0 + y) * (1 - fx) + value(x0 + x + 1, y0 + y) * fx
            val below = value(x0 + x, y0 + y + 1) * (1 - fx) + value(x0 + x + 1, y0 + y + 1) * fx
            out[y * width + x] = (above * (1 - fy) + below * fy).toFloat()
        }
    }
    return out
}
