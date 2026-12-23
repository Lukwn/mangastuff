package com.lukwn.lectormanga

import com.lukwn.lectormanga.ui.widget.TitleFit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TitleFitTest {
    private val measure: (String) -> Float = { it.length * 0.4f }

    private fun fit(title: String, width: Float = 370f, maxHeight: Float = 216f, maxSize: Float = 136f) =
        TitleFit.fit(title, width, maxHeight, maxSize, measure = measure)

    @Test
    fun aShortTitleStaysInOneLineAtItsLargest() {
        val fit = fit("Jojo")
        assertEquals(listOf("Jojo"), fit.lines)
        assertEquals(136f, fit.size, 0f)
    }

    @Test
    fun wordsAreSharedOutEvenly() {
        assertEquals(listOf("Solo", "Leveling"), fit("Solo Leveling").lines)
        assertEquals(
            listOf("That Time I Got", "Reincarnated", "as a Slime"),
            fit("That Time I Got Reincarnated as a Slime", maxHeight = 200f).lines,
        )
    }

    @Test
    fun nothingGetsOutOfTheBox() {
        val titles = listOf(
            "A",
            "Berserk",
            "  Attack   on Titan ",
            "Supercalifragilisticexpialidocious",
            "The Reborn Young Lord is an Assassin Who Only Wanted to Live a Quiet Life in the Countryside",
        )
        for (title in titles) for (width in listOf(200f, 370f, 900f)) {
            val fit = fit(title, width)
            assertEquals(title.trim().replace(Regex("\\s+"), " "), fit.lines.joinToString(" "))
            assertTrue(title, fit.lines.maxOf(measure) * fit.size <= width)
            assertTrue(title, fit.lines.size * TitleFit.LINE_HEIGHT * fit.size <= 216.01f)
        }
    }
}
