package com.lukwn.lectormanga.data.storage

object SanitizeFilename {
    private val FORBIDDEN_CHARS = Regex("""[\\/:*?"<>|\u0000-\u001F\u007F]""")
    private val MULTI_WHITESPACE = Regex("""\s+""")
    private val RESERVED_NAMES = setOf(
        "CON", "PRN", "AUX", "NUL",
        "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    )

    fun sanitize(input: String, fallback: String = "untitled", maxLength: Int = 80): String {
        val cleaned = input
            .replace(FORBIDDEN_CHARS, "_")
            .replace(MULTI_WHITESPACE, " ")
            .trim()
            .trimEnd('.', ' ')
        val base = if (cleaned.isEmpty()) fallback else cleaned
        val safe = if (base.uppercase() in RESERVED_NAMES) "_$base" else base
        return if (safe.length > maxLength) {
            safe.take(maxLength).trimEnd('.', ' ')
                .ifEmpty { fallback }
        } else {
            safe
        }
    }

    fun chapterCbzName(chapterName: String, chapterId: Int): String {
        val sanitized = sanitize(chapterName, fallback = "chapter_$chapterId", maxLength = 70)
        return "${sanitized}_${chapterId}.cbz"
    }

    fun guessImageExtension(urlOrName: String): String {
        val clean = urlOrName.substringBefore('?').substringBefore('#')
        val ext = clean.substringAfterLast('.', "").lowercase()
        return when (ext) {
            "jpg", "jpeg", "png", "webp", "gif", "avif", "bmp" -> if (ext == "jpeg") "jpg" else ext
            else -> "jpg"
        }
    }
}
