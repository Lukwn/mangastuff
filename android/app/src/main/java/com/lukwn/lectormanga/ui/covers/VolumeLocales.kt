package com.lukwn.lectormanga.ui.covers

import com.lukwn.lectormanga.data.covers.Volume
import java.util.Locale

// Mirror of localesOf and localeLabel in web/src/features/covers/volume-queries.ts: change both together.

/** Which locale goes first when two have as many volumes. */
private val PREFERRED = listOf("es", "es-la", "en", "ja")

private fun rank(locale: String) = PREFERRED.indexOf(locale).let { if (it == -1) PREFERRED.size else it }

/** Locales with some cover, the one with most volumes first. */
fun localesOf(volumes: List<Volume>): List<String> =
    volumes.flatMap { volume -> volume.covers.map { it.locale }.distinct() }
        .groupingBy { it }
        .eachCount()
        .entries
        .sortedWith(
            compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { rank(it.key) }.thenBy { it.key },
        )
        .map { it.key }

fun localeLabel(locale: String): String {
    val spanish = Locale("es")
    val name = if (locale == "es-la") {
        "español (Latinoamérica)"
    } else {
        // Empty if it is not a language tag: shown as it comes.
        Locale.forLanguageTag(locale).getDisplayName(spanish).ifEmpty { locale }
    }
    return name.replaceFirstChar { it.titlecase(spanish) }
}
