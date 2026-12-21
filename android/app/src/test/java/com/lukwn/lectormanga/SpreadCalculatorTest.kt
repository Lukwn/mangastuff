package com.lukwn.lectormanga

import com.lukwn.lectormanga.ui.reader.PageSize
import com.lukwn.lectormanga.ui.reader.SpreadCalculator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SpreadCalculatorTest {
    @Test
    fun singlePageProducesOnePagePerSpreadPlusEndPanel() {
        val spreads = SpreadCalculator.buildSpreads(
            pageCount = 3,
            doublePage = false,
            singleCover = true,
            sizes = emptyMap(),
        )
        assertEquals(4, spreads.size)
        assertEquals(listOf(0), spreads[0].pageIndices)
        assertEquals(listOf(1), spreads[1].pageIndices)
        assertEquals(listOf(2), spreads[2].pageIndices)
        assertTrue(spreads[3].isEndPanel)
    }

    @Test
    fun doublePageRespectsSingleCoverAndLandscapeSolo() {
        val sizes = mapOf(
            3 to PageSize(1600, 900), // landscape!
        )
        val spreads = SpreadCalculator.buildSpreads(
            pageCount = 6,
            doublePage = true,
            singleCover = true,
            sizes = sizes,
        )
        // [0], [1,2], [3], [4,5], [end]
        assertEquals(5, spreads.size)
        assertEquals(listOf(0), spreads[0].pageIndices)
        assertEquals(listOf(1, 2), spreads[1].pageIndices)
        assertEquals(listOf(3), spreads[2].pageIndices)
        assertEquals(listOf(4, 5), spreads[3].pageIndices)
        assertTrue(spreads[4].isEndPanel)

        assertEquals(3, SpreadCalculator.spreadIndexForPage(spreads, 5))
        assertEquals(5, SpreadCalculator.progressPageForSpread(spreads[3], 6))
        assertEquals("5-6 / 6", SpreadCalculator.labelForSpread(spreads[3], 6))
    }

    @Test
    fun doublePageWithoutSingleCoverPairsFromZero() {
        val spreads = SpreadCalculator.buildSpreads(
            pageCount = 4,
            doublePage = true,
            singleCover = false,
            sizes = emptyMap(),
        )
        assertEquals(listOf(0, 1), spreads[0].pageIndices)
        assertEquals(listOf(2, 3), spreads[1].pageIndices)
        assertTrue(spreads[2].isEndPanel)
    }
}
