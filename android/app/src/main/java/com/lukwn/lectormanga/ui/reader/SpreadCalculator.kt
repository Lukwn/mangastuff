package com.lukwn.lectormanga.ui.reader

data class PageSize(val width: Int, val height: Int) {
    val isLandscape: Boolean get() = width > height && height > 0
}

/**
 * A single spread holds 1 or 2 page indices, or is empty when representing the
 * virtual end-of-chapter panel.
 */
data class Spread(
    val pageIndices: List<Int>,
    val isEndPanel: Boolean = false,
)

/**
 * Pure spread grouping mirroring `web/src/features/reader/paged/spreads.ts`.
 * In double-page mode, `singleCover` keeps index 0 alone, and any measured landscape
 * page (`width > height`) occupies its own spread without breaking subsequent pairs.
 */
object SpreadCalculator {
    fun buildSpreads(
        pageCount: Int,
        doublePage: Boolean,
        singleCover: Boolean,
        sizes: Map<Int, PageSize>,
    ): List<Spread> {
        if (pageCount <= 0) return listOf(Spread(emptyList(), isEndPanel = true))

        val spreads = ArrayList<Spread>(pageCount)
        if (!doublePage) {
            for (i in 0 until pageCount) {
                spreads.add(Spread(listOf(i)))
            }
        } else {
            var i = 0
            if (singleCover) {
                spreads.add(Spread(listOf(0)))
                i = 1
            }
            while (i < pageCount) {
                val firstSize = sizes[i]
                if (firstSize?.isLandscape == true || i + 1 >= pageCount) {
                    spreads.add(Spread(listOf(i)))
                    i++
                    continue
                }
                val secondSize = sizes[i + 1]
                if (secondSize?.isLandscape == true) {
                    spreads.add(Spread(listOf(i)))
                    i++
                    continue
                }
                spreads.add(Spread(listOf(i, i + 1)))
                i += 2
            }
        }
        spreads.add(Spread(emptyList(), isEndPanel = true))
        return spreads
    }

    fun spreadIndexForPage(spreads: List<Spread>, pageIndex: Int): Int {
        if (spreads.isEmpty()) return 0
        if (pageIndex < 0) return 0
        val match = spreads.indexOfFirst { pageIndex in it.pageIndices }
        return if (match >= 0) match else spreads.lastIndex
    }

    fun progressPageForSpread(spread: Spread, pageCount: Int): Int {
        if (spread.isEndPanel) return (pageCount - 1).coerceAtLeast(0)
        return spread.pageIndices.maxOrNull() ?: 0
    }

    fun labelForSpread(spread: Spread, pageCount: Int): String {
        if (pageCount <= 0) return "0 / 0"
        if (spread.isEndPanel) return "$pageCount / $pageCount"
        val first = (spread.pageIndices.firstOrNull() ?: 0) + 1
        val last = (spread.pageIndices.lastOrNull() ?: 0) + 1
        return if (first == last) "$first / $pageCount" else "$first-$last / $pageCount"
    }
}
