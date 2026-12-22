package com.lukwn.lectormanga.ui.common

import java.text.Normalizer
import java.text.SimpleDateFormat
import java.time.Instant
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.Date
import java.util.Locale

object FormatUtils {
    private val diacritics = Regex("\\p{Mn}+")
    private val esLocale = Locale("es", "ES")
    private val uploadDateFormat = ThreadLocal.withInitial {
        SimpleDateFormat("dd/MM/yyyy", esLocale)
    }

    fun normalizeForSearch(input: String): String {
        val decomposed = Normalizer.normalize(input, Normalizer.Form.NFD)
        return diacritics.replace(decomposed, "").lowercase(Locale.ROOT).trim()
    }

    fun formatBytes(bytes: Long): String {
        if (bytes <= 0L) return "0 MB"
        val mb = bytes / (1024.0 * 1024.0)
        return if (mb >= 1024.0) {
            "%.2f GB".format(Locale.US, mb / 1024.0)
        } else {
            "%.1f MB".format(Locale.US, mb)
        }
    }

    /** Suwayomi's language codes: "es", "pt-BR", "all" and "localsourcelang". */
    fun languageName(code: String): String = when (code) {
        "localsourcelang" -> "Archivos del servidor"
        "all" -> "Varios idiomas"
        else -> Locale.forLanguageTag(code).getDisplayName(esLocale).ifEmpty { code }
            .replaceFirstChar { it.titlecase(esLocale) }
    }

    /** 12.0 → "12", 12.5 → "12.5". Suwayomi has them as floats: 12.3 arrives as 12.300000190734863. */
    fun chapterNumber(number: Double): String {
        val rounded = Math.round(number * 100) / 100.0
        return if (rounded % 1.0 == 0.0) rounded.toLong().toString() else rounded.toString()
    }

    /** «hoy», «ayer», «hace 5 días»… by calendar days; the web does the same in `relative-day.ts`. */
    fun relativeDay(millis: Long, now: Long, zone: ZoneId = ZoneId.systemDefault()): String {
        fun day(time: Long) = Instant.ofEpochMilli(time).atZone(zone).toLocalDate()
        val days = ChronoUnit.DAYS.between(day(millis), day(now))
        // Halves are rounded down, as the web does.
        val months = (days + 14) / 30
        val years = (days + 182) / 365
        return when {
            days <= 0 -> "hoy"
            days == 1L -> "ayer"
            days == 2L -> "anteayer"
            days < 30 -> "hace $days días"
            days < 365 -> if (months == 1L) "el mes pasado" else "hace $months meses"
            else -> if (years == 1L) "el año pasado" else "hace $years años"
        }
    }

    fun formatUploadDateMs(millis: Long): String {
        if (millis <= 0L) return ""
        return uploadDateFormat.get()?.format(Date(millis)).orEmpty()
    }

    fun stripHtml(input: String?): String {
        if (input.isNullOrBlank()) return ""
        return input
            // AniList writes "<br>" and a line break for the same line.
            .replace(Regex("<br\\s*/?>[ \\t]*(\\r?\\n)?", RegexOption.IGNORE_CASE), "\n")
            .replace(Regex("<[^>]+>"), "")
            .replace("&quot;", "\"")
            .replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&#39;", "'")
            .replace(Regex("\\n\\s*\\n\\s*"), "\n\n")
            .trim()
    }

    /** Suwayomi's MangaStatus, or null when the source does not say it. */
    fun mangaStatus(status: String?): String? = when (status) {
        "ONGOING" -> "En publicación"
        "COMPLETED" -> "Completado"
        "PUBLISHING_FINISHED" -> "Publicación finalizada"
        "ON_HIATUS" -> "En pausa"
        "CANCELLED" -> "Cancelado"
        "LICENSED" -> "Licenciado"
        else -> null
    }
}
