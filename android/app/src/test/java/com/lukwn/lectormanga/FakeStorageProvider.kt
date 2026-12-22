package com.lukwn.lectormanga

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import java.io.File

/**
 * Minimal stand-in for Android's external storage provider, backed by a real directory, so
 * tests go through the same Storage Access Framework calls as on a device.
 */
class FakeStorageProvider : ContentProvider() {
    lateinit var root: File

    val treeUri: Uri = DocumentsContract.buildTreeDocumentUri(AUTHORITY, ROOT_ID)

    override fun onCreate(): Boolean = true

    private fun fileOf(uri: Uri): File {
        val id = if (uri.pathSegments.contains("document")) {
            DocumentsContract.getDocumentId(uri)
        } else {
            DocumentsContract.getTreeDocumentId(uri)
        }
        return File(root, id.removePrefix(ROOT_ID).trimStart('/'))
    }

    private fun idOf(file: File): String {
        val path = file.relativeTo(root).invariantSeparatorsPath
        return if (path.isEmpty()) ROOT_ID else "$ROOT_ID/$path"
    }

    override fun query(
        uri: Uri,
        projection: Array<out String>?,
        selection: String?,
        selectionArgs: Array<out String>?,
        sortOrder: String?,
    ): Cursor {
        val target = fileOf(uri)
        val files = when {
            uri.lastPathSegment == "children" -> target.listFiles().orEmpty().sortedBy { it.name }
            target.exists() -> listOf(target)
            else -> emptyList()
        }
        val columns = projection ?: arrayOf(Document.COLUMN_DOCUMENT_ID)
        return MatrixCursor(columns).apply {
            for (file in files) {
                addRow(
                    columns.map { column ->
                        when (column) {
                            Document.COLUMN_DOCUMENT_ID -> idOf(file)
                            Document.COLUMN_DISPLAY_NAME -> file.name
                            Document.COLUMN_MIME_TYPE ->
                                if (file.isDirectory) Document.MIME_TYPE_DIR else "application/octet-stream"
                            Document.COLUMN_SIZE -> file.length()
                            Document.COLUMN_LAST_MODIFIED -> file.lastModified()
                            Document.COLUMN_FLAGS ->
                                Document.FLAG_DIR_SUPPORTS_CREATE or Document.FLAG_SUPPORTS_WRITE or Document.FLAG_SUPPORTS_DELETE
                            else -> null
                        }
                    },
                )
            }
        }
    }

    @Suppress("DEPRECATION")
    override fun call(method: String, arg: String?, extras: Bundle?): Bundle? {
        val uri = extras?.getParcelable<Uri>("uri") ?: return null
        val target = fileOf(uri)
        return when (method) {
            "android:createDocument" -> {
                val file = File(target, extras.getString(Document.COLUMN_DISPLAY_NAME)!!)
                if (extras.getString(Document.COLUMN_MIME_TYPE) == Document.MIME_TYPE_DIR) file.mkdirs() else file.createNewFile()
                Bundle().apply {
                    putParcelable("uri", DocumentsContract.buildDocumentUriUsingTree(treeUri, idOf(file)))
                }
            }
            "android:deleteDocument" -> Bundle().also { target.deleteRecursively() }
            else -> null
        }
    }

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor =
        ParcelFileDescriptor.open(fileOf(uri), ParcelFileDescriptor.parseMode(mode))

    override fun getType(uri: Uri): String? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = 0

    companion object {
        const val AUTHORITY = "com.android.externalstorage.documents"
        private const val ROOT_ID = "primary:Manga"
    }
}
