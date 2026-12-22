package com.lukwn.lectormanga.ui.common

/** How chapters are called on screen; the web does the same in `chapter-label.ts`. */
object ChapterLabel {
    private val PREFIX = Regex(
        """^\s*(?:vol(?:ume|umen|\.)?\s*\d+[\s,.:-]*)?""" +
            """(?:chapter|cap[ií]tulo|episode|episodio|cap|ch|ep)?[\s.:#-]*0*(\d+(?:[.,]\d+)?)""",
        RegexOption.IGNORE_CASE,
    )
    private val SEPARATOR = Regex("""^[\s.:,–—-]+""")

    /** «59», «12.5», or null when the source does not number it. */
    fun number(chapterNumber: Double): String? =
        chapterNumber.takeIf { it >= 0 }?.let(FormatUtils::chapterNumber)

    /** What the name says besides the number, which is printed apart: «Chapter 59: The duel» → «The duel». */
    fun title(name: String, chapterNumber: Double): String {
        val whole = name.trim()
        val number = number(chapterNumber) ?: return whole
        val match = PREFIX.find(whole) ?: return whole
        if (match.groupValues[1].replace(',', '.').toDouble() != number.toDouble()) return whole
        val rest = whole.substring(match.range.last + 1)
        // «59th night», «3D»: that number was part of a word.
        if (rest.firstOrNull()?.isLetterOrDigit() == true) return whole
        return rest.replace(SEPARATOR, "").trim()
    }

    /** For sentences: «el 59», or its name when it has no number. */
    fun reference(name: String, chapterNumber: Double): String =
        number(chapterNumber)?.let { "el $it" } ?: name
}
