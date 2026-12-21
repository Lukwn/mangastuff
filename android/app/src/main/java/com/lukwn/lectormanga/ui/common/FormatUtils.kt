package com.lukwn.lectormanga.ui.common

import java.text.Normalizer
import java.text.SimpleDateFormat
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

    fun formatUploadDateMs(millis: Long): String {
        if (millis <= 0L) return ""
        return uploadDateFormat.get()?.format(Date(millis)).orEmpty()
    }

    fun stripHtml(input: String?): String {
        if (input.isNullOrBlank()) return ""
        return input
            .replace(Regex("<br\\s*/?>", RegexOption.IGNORE_CASE), "\n")
            .replace(Regex("<[^>]+>"), "")
            .replace("&quot;", "\"")
            .replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&#39;", "'")
            .trim()
    }
}
