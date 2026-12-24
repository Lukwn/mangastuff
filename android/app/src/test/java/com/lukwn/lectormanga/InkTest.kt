package com.lukwn.lectormanga

import com.lukwn.lectormanga.ui.common.inkIn
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same cases as ink.test.ts. */
class InkTest {
    private val size = 64

    /** Grey pixels, with the lightness [value] gives each column, from 0 to 1. */
    private fun grey(value: (Int) -> Double) = IntArray(size * size) {
        val level = Math.round(value(it % size) * 255).toInt()
        (0xFF shl 24) or (level shl 16) or (level shl 8) or level
    }

    private fun ink(pixels: IntArray, exposure: Float = 1f) =
        inkIn(pixels, size, size, exposure).map { it.toInt() and 0xFF }

    @Test
    fun givesBackAsManyPixelsAsItTakes() {
        assertEquals(size * size, ink(grey { 0.5 }).size)
    }

    @Test
    fun leavesFlatWhiteCleanAndCoversFlatBlack() {
        assertTrue(ink(grey { 1.0 }).all { it == 0 })
        assertTrue(ink(grey { 0.0 }).all { it == 255 })
    }

    @Test
    fun leavesAFlatMidGreyCleanOnceExposed() {
        assertTrue(ink(grey { 0.5 }, 1.2f).all { it == 0 })
    }

    @Test
    fun inksAThinLineDarkerThanItsSurroundingsAndNothingAwayFromIt() {
        val all = ink(grey { if (it in 30..33) 0.35 else 0.8 })
        val row = all.subList(size / 2 * size, (size / 2 + 1) * size)
        assertEquals(255, row[31])
        assertEquals(255, row[32])
        assertTrue((row.subList(0, 24) + row.subList(40, size)).all { it == 0 })
    }
}
