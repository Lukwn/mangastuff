package com.lukwn.lectormanga.data.storage

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import androidx.documentfile.provider.DocumentFile
import com.lukwn.lectormanga.data.prefs.AppPrefs
import java.io.FileInputStream
import java.io.IOException
import java.io.OutputStream
import java.util.zip.CRC32
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

data class CreatedCbzFile(
    val document: DocumentFile,
    val fileName: String,
    val outputStream: OutputStream,
)

data class DownloadedFile(
    val name: String,
    val uri: String,
    val sizeBytes: Long,
    val lastModifiedMs: Long,
)

data class DownloadedFolder(
    val name: String,
    val files: List<DownloadedFile>,
)

/**
 * Manages user-selected local download directories via Android Storage Access Framework (SAF).
 * Supports both internal storage and removable microSD cards without broad storage permissions.
 */
class SafStorageManager(
    private val context: Context,
    private val prefs: AppPrefs,
) {
    private val resolver = context.contentResolver

    fun persistTreePermission(uri: Uri): String {
        val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        resolver.takePersistableUriPermission(uri, flags)
        val label = buildReadableLabel(uri)
        prefs.downloadTreeUri = uri.toString()
        prefs.downloadTreeLabel = label
        return label
    }

    fun getTreeUri(): Uri? = prefs.downloadTreeUri?.let { Uri.parse(it) }

    fun getTreeLabel(): String? {
        val saved = prefs.downloadTreeLabel
        if (!saved.isNullOrBlank()) return saved
        return getTreeUri()?.let { buildReadableLabel(it) }
    }

    fun hasValidDownloadFolder(): Boolean {
        val uri = getTreeUri() ?: return false
        val hasPerm = resolver.persistedUriPermissions.any {
            it.uri == uri && it.isReadPermission && it.isWritePermission
        }
        if (!hasPerm) return false
        val root = DocumentFile.fromTreeUri(context, uri) ?: return false
        return root.exists() && root.canWrite()
    }

    fun createChapterCbzStream(mangaTitle: String, chapterName: String, chapterId: Int): CreatedCbzFile {
        val rootUri = getTreeUri() ?: throw IOException("No hay carpeta de descargas configurada.")
        val root = DocumentFile.fromTreeUri(context, rootUri)
            ?: throw IOException("No se pudo acceder a la carpeta de descargas.")
        if (!root.canWrite()) {
            throw IOException("La carpeta seleccionada no tiene permisos de escritura.")
        }

        val mangaDirName = SanitizeFilename.mangaFolderName(mangaTitle)
        val mangaDir = root.findFile(mangaDirName)?.takeIf { it.isDirectory }
            ?: root.createDirectory(mangaDirName)
            ?: throw IOException("No se pudo crear la carpeta del manga.")

        val fileName = SanitizeFilename.chapterCbzName(chapterName, chapterId)
        mangaDir.findFile(fileName)?.delete()

        val doc = mangaDir.createFile("application/vnd.comicbook+zip", fileName)
            ?: mangaDir.createFile("application/octet-stream", fileName)
            ?: throw IOException("No se pudo crear el archivo .cbz en la carpeta seleccionada.")

        val outputStream = resolver.openOutputStream(doc.uri, "wt")
            ?: run {
                doc.delete()
                throw IOException("No se pudo abrir el archivo .cbz para escritura.")
            }

        return CreatedCbzFile(doc, fileName, outputStream)
    }

    fun writeStoredEntry(zipOut: ZipOutputStream, entryName: String, bytes: ByteArray) {
        val crc = CRC32().apply { update(bytes) }
        val entry = ZipEntry(entryName).apply {
            method = ZipEntry.STORED
            size = bytes.size.toLong()
            compressedSize = bytes.size.toLong()
            this.crc = crc.value
        }
        zipOut.putNextEntry(entry)
        zipOut.write(bytes)
        zipOut.closeEntry()
    }

    fun openSeekableZip(cbzUriString: String): SeekableZipReader {
        val uri = Uri.parse(cbzUriString)
        val pfd = resolver.openFileDescriptor(uri, "r")
            ?: throw IOException("No se pudo abrir el archivo .cbz local.")
        val fis = FileInputStream(pfd.fileDescriptor)
        return SeekableZipReader(fis.channel) {
            runCatching { fis.close() }
            runCatching { pfd.close() }
        }
    }

    /**
     * `.cbz` files in the selected folder, grouped by the folder that contains them. Looks a
     * few levels down in case the user picked a parent folder.
     */
    fun listDownloads(): List<DownloadedFolder> {
        val treeUri = getTreeUri() ?: return emptyList()
        val folders = ArrayList<DownloadedFolder>()

        fun visit(documentId: String, name: String, depth: Int) {
            val files = ArrayList<DownloadedFile>()
            val subfolders = ArrayList<Pair<String, String>>()
            // One query per folder: DocumentFile would need several per file.
            resolver.query(
                DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, documentId),
                CHILD_COLUMNS,
                null,
                null,
                null,
            )?.use { cursor ->
                while (cursor.moveToNext()) {
                    val childId = cursor.getString(0) ?: continue
                    val childName = cursor.getString(1) ?: continue
                    if (cursor.getString(2) == DocumentsContract.Document.MIME_TYPE_DIR) {
                        if (!childName.startsWith(".")) subfolders += childId to childName
                    } else if (childName.endsWith(".cbz", ignoreCase = true)) {
                        files += DownloadedFile(
                            name = childName,
                            uri = DocumentsContract.buildDocumentUriUsingTree(treeUri, childId).toString(),
                            sizeBytes = cursor.getLong(3),
                            lastModifiedMs = cursor.getLong(4),
                        )
                    }
                }
            }
            if (files.isNotEmpty()) folders += DownloadedFolder(name, files)
            if (depth < MAX_SCAN_DEPTH) subfolders.forEach { (id, childName) -> visit(id, childName, depth + 1) }
        }

        // The root has a name of its own in case the user picked the folder of a single manga.
        val rootName = DocumentFile.fromTreeUri(context, treeUri)?.name.orEmpty()
        visit(DocumentsContract.getTreeDocumentId(treeUri), rootName, depth = 0)
        return folders
    }

    fun exists(uriString: String): Boolean {
        return runCatching {
            val doc = DocumentFile.fromSingleUri(context, Uri.parse(uriString))
            doc != null && doc.exists() && doc.length() > 0L
        }.getOrDefault(false)
    }

    fun deleteCbz(uriString: String): Boolean {
        return runCatching {
            val uri = Uri.parse(uriString)
            val doc = DocumentFile.fromSingleUri(context, uri) ?: return false
            val deleted = doc.delete()
            // Clean up empty parent manga folder if possible.
            val parent = doc.parentFile
            if (parent != null && parent.isDirectory && parent.listFiles().isEmpty()) {
                parent.delete()
            }
            deleted
        }.getOrDefault(false)
    }

    private fun buildReadableLabel(uri: Uri): String {
        val docId = runCatching { DocumentsContract.getTreeDocumentId(uri) }.getOrNull()
        if (!docId.isNullOrBlank()) {
            val volume = docId.substringBefore(':', "")
            val relPath = docId.substringAfter(':', "").trimStart('/')
            val storageName = when {
                volume.equals("primary", ignoreCase = true) -> "Almacenamiento interno"
                volume.isNotBlank() -> "Tarjeta SD ($volume)"
                else -> "Carpeta"
            }
            return if (relPath.isNotBlank()) "$storageName / $relPath" else storageName
        }
        return uri.lastPathSegment ?: uri.toString()
    }

    private companion object {
        const val MAX_SCAN_DEPTH = 2
        val CHILD_COLUMNS = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED,
        )
    }
}
