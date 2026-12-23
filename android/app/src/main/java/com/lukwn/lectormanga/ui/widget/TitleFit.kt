package com.lukwn.lectormanga.ui.widget

/** How to print a headline as large as its box lets it be; the web does the same in `title-size.ts`. */
object TitleFit {
    /** Taller blocks of text would no longer be a title. */
    private const val MAX_LINES = 5
    const val LINE_HEIGHT = 0.88f

    /** What the block has on its right, in em. */
    const val END = 0.1f

    class Fit(val size: Float, val lines: List<String>)

    /** [measure] gives the width of a text in em; [extraHeight] is what the block adds to its lines, in em. */
    fun fit(
        title: String,
        width: Float,
        maxHeight: Float,
        maxSize: Float,
        extraHeight: Float = 0f,
        maxLines: Int = MAX_LINES,
        measure: (String) -> Float,
    ): Fit {
        val words = title.trim().split(Regex("\\s+"))
        return (1..minOf(maxLines, words.size)).map { count ->
            val lines = split(words, count, measure)
            val widest = lines.maxOf(measure) + END
            Fit(minOf(maxSize, maxHeight / (count * LINE_HEIGHT + extraHeight), width / widest), lines)
        }.maxBy { it.size }
    }

    /** The words in [count] lines as even as possible: the widest one is the narrowest it can be. */
    private fun split(words: List<String>, count: Int, measure: (String) -> Float): List<String> {
        fun line(from: Int, to: Int) = words.subList(from, to).joinToString(" ")
        // best[i]: for the first i + 1 words with the lines used so far, how wide and where each one starts.
        var best = words.indices.map { measure(line(0, it + 1)) to listOf(0) }
        repeat(count - 1) {
            best = words.indices.map { last ->
                (1..last)
                    .map { cut -> maxOf(best[cut - 1].first, measure(line(cut, last + 1))) to best[cut - 1].second + cut }
                    .minByOrNull { it.first }
                    ?.takeIf { it.first < best[last].first }
                    ?: best[last]
            }
        }
        val starts = best.last().second
        return starts.mapIndexed { i, from -> line(from, starts.getOrElse(i + 1) { words.size }) }
    }
}
