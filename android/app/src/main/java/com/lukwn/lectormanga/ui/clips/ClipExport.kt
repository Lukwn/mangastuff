package com.lukwn.lectormanga.ui.clips

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.MediaStore
import androidx.annotation.RequiresApi
import com.lukwn.lectormanga.data.clips.Clip
import com.lukwn.lectormanga.data.storage.SanitizeFilename
import java.io.File
import java.io.IOException

/** Saves the image of a clipping outside the app, byte for byte. */
object ClipExport {

    data class Format(val mimeType: String, val extension: String)

    private const val FOLDER = "Pictures/Mangastuff"

    /** Where the image is fetched before it is saved; overwritten each time. */
    fun tempFile(context: Context): File = File(context.cacheDir, "clip-download")

    /** Told by its first bytes: the address of the image has no extension. */
    fun formatOf(file: File): Format {
        val head = ByteArray(12)
        val read = file.inputStream().use { input ->
            var total = 0
            while (total < head.size) {
                val count = input.read(head, total, head.size - total)
                if (count < 0) break
                total += count
            }
            total
        }
        fun has(offset: Int, vararg bytes: Int) =
            read >= offset + bytes.size && bytes.indices.all { head[offset + it] == bytes[it].toByte() }
        fun has(offset: Int, text: String) = has(offset, *text.map { it.code }.toIntArray())
        return when {
            has(0, "RIFF") && has(8, "WEBP") -> Format("image/webp", "webp")
            has(0, 0xFF, 0xD8, 0xFF) -> Format("image/jpeg", "jpg")
            has(0, 0x89, 'P'.code, 'N'.code, 'G'.code) -> Format("image/png", "png")
            else -> throw IOException("La imagen no tiene un formato conocido.")
        }
    }

    fun fileName(clip: Clip, format: Format): String {
        val manga = SanitizeFilename.sanitize(clip.mangaTitle, fallback = "Manga")
        val chapter = SanitizeFilename.sanitize(clip.chapterName, fallback = "chapter_${clip.chapterId}")
        return "$manga - $chapter, página ${clip.page + 1}.${format.extension}"
    }

    /** Into the gallery, which needs no permission. */
    @RequiresApi(29)
    fun saveToGallery(context: Context, image: File, name: String, format: Format) {
        val resolver = context.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, name)
            put(MediaStore.Images.Media.MIME_TYPE, format.mimeType)
            put(MediaStore.Images.Media.RELATIVE_PATH, FOLDER)
            put(MediaStore.Images.Media.IS_PENDING, 1)
        }
        val collection = MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val uri = resolver.insert(collection, values) ?: throw IOException(CANNOT_SAVE)
        try {
            write(context, image, uri)
            val done = ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }
            resolver.update(uri, done, null, null)
        } catch (e: Throwable) {
            runCatching { resolver.delete(uri, null, null) }
            throw e
        }
    }

    /** Into the document the system picker has just created; it does not stay behind empty. */
    fun writeDocument(context: Context, image: File, uri: Uri) {
        try {
            write(context, image, uri)
        } catch (e: Throwable) {
            runCatching { DocumentsContract.deleteDocument(context.contentResolver, uri) }
            throw e
        }
    }

    private const val CANNOT_SAVE = "No se ha podido guardar el archivo."

    private fun write(context: Context, image: File, uri: Uri) {
        // The cache can be cleared while the picker is open.
        if (!image.exists()) throw IOException("La imagen ya no está disponible: vuelve a descargarla.")
        val output = context.contentResolver.openOutputStream(uri) ?: throw IOException(CANNOT_SAVE)
        output.use { out -> image.inputStream().use { it.copyTo(out) } }
    }
}
