package com.lukwn.lectormanga.ui.reader

import android.content.Context
import android.graphics.BitmapFactory
import com.lukwn.lectormanga.data.network.SuwayomiApi
import com.lukwn.lectormanga.data.storage.SafStorageManager
import com.lukwn.lectormanga.data.storage.SeekableZipReader
import com.lukwn.lectormanga.data.storage.ZipPageEntry
import java.io.Closeable
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * Unified page source supporting both local SAF `.cbz` archives (random-access, 100% offline)
 * and remote Suwayomi page URLs (authenticated OkHttp with bounded temp disk cache).
 *
 * Strictly enforces a sliding window cache on disk so 2 GB RAM devices stay lean.
 */
class ReaderPageSource(
    context: Context,
    val chapterId: Int,
    private val localCbzUri: String?,
    private val remoteUrls: List<String>,
    private val safStorage: SafStorageManager,
    private val okHttpClient: OkHttpClient,
    private val suwayomiApi: SuwayomiApi,
) : Closeable {

    val isLocal: Boolean = !localCbzUri.isNullOrBlank()

    // One of its own: two readers can have the same chapter open, and closing one must not empty the other.
    private val windowDir = File(
        File(context.cacheDir, if (isLocal) LOCAL_WINDOWS else REMOTE_WINDOWS),
        "$chapterId-${UUID.randomUUID().toString().take(8)}",
    )
    private val semaphore = Semaphore(2)
    private var zipReader: SeekableZipReader? = null
    private var zipEntries: List<ZipPageEntry> = emptyList()

    private val measuredSizes = ConcurrentHashMap<Int, PageSize>()
    private val pageFiles = ConcurrentHashMap<Int, File>()
    private val pageLocks = ConcurrentHashMap<Int, Mutex>()
    private val margins = ConcurrentHashMap<Int, Insets>()
    /** One at a time: each decodes a page. */
    private val measuring = Mutex()

    @Volatile
    private var closed = false

    val pageCount: Int
        get() = if (isLocal) zipEntries.size else remoteUrls.size

    @Synchronized
    fun open() {
        windowDir.mkdirs()
        if (isLocal) {
            val reader = safStorage.openSeekableZip(localCbzUri!!)
            zipReader = reader
            zipEntries = reader.pages
        }
    }

    fun getCachedSize(index: Int): PageSize? = measuredSizes[index]

    fun getAllSizes(): Map<Int, PageSize> = measuredSizes.toMap()

    fun getReadyFile(index: Int): File? {
        val file = pageFiles[index]
        return if (file != null && file.exists() && file.length() > 0L) file else null
    }

    suspend fun loadPage(index: Int): File = withContext(Dispatchers.IO) {
        if (index !in 0 until pageCount) throw IndexOutOfBoundsException("Page $index out of range 0..<$pageCount")
        getReadyFile(index)?.let { return@withContext it }

        // The preload and the page on screen ask for the same one almost at once.
        val pageLock = pageLocks.getOrPut(index) { Mutex() }
        pageLock.withLock {
            getReadyFile(index)?.let { return@withLock it }
            semaphore.withPermit { fetchPage(index) }
        }
    }

    fun hasMargins(index: Int): Boolean = margins.containsKey(index)

    /** What can be trimmed off a page. Worked out once, and kept after its file is dropped. */
    suspend fun marginsOf(index: Int): Insets = margins[index] ?: withContext(Dispatchers.IO) {
        val file = loadPage(index)
        measuring.withLock {
            // Dropped while it was being read: it is asked for again.
            margins[index] ?: measureMargins(file).also { if (file.exists()) margins[index] = it }
        }
    }

    /** Drops a file that could not be shown, so that the page is fetched again. */
    fun forget(index: Int) {
        pageFiles.remove(index)?.delete()
        margins.remove(index)
    }

    private fun fetchPage(index: Int): File {
        if (closed) throw IOException("El capítulo está cerrado.")
        // The system may have emptied the cache.
        windowDir.mkdirs()
        val dest = File(windowDir, "p_%03d.img".format(index))
        if (isLocal) {
            val reader = zipReader ?: throw IOException("El archivo .cbz local está cerrado.")
            val entry = zipEntries[index]
            reader.extractEntryToFile(entry, dest)
        } else {
            val url = suwayomiApi.resolveUrl(remoteUrls[index])
                ?: throw IOException("URL de página inválida.")
            downloadToFile(url, dest)
        }
        // Closed while it was on its way: nothing would delete it.
        if (closed) {
            windowDir.deleteRecursively()
            throw IOException("El capítulo está cerrado.")
        }
        measureAndCache(index, dest)
        pageFiles[index] = dest
        return dest
    }

    fun evictOutsideWindow(centerIndex: Int, behind: Int = 2, ahead: Int = 5) {
        val keepStart = (centerIndex - behind).coerceAtLeast(0)
        val keepEnd = (centerIndex + ahead).coerceAtMost((pageCount - 1).coerceAtLeast(0))
        val iterator = pageFiles.entries.iterator()
        while (iterator.hasNext()) {
            val (idx, file) = iterator.next()
            if (idx < keepStart || idx > keepEnd) {
                runCatching { file.delete() }
                iterator.remove()
            }
        }
    }

    private fun downloadToFile(url: String, dest: File) {
        dest.parentFile?.mkdirs()
        val tmp = File(dest.parentFile, "${dest.name}.tmp")
        try {
            val req = Request.Builder().url(url).get().build()
            okHttpClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) throw IOException("HTTP ${res.code} al cargar página")
                val body = res.body ?: throw IOException("Respuesta vacía")
                body.byteStream().use { input ->
                    tmp.outputStream().use { output -> input.copyTo(output) }
                }
            }
            if (dest.exists()) dest.delete()
            if (!tmp.renameTo(dest)) {
                tmp.copyTo(dest, overwrite = true)
                tmp.delete()
            }
        } catch (ce: CancellationException) {
            tmp.delete()
            throw ce
        } catch (t: Throwable) {
            tmp.delete()
            throw t
        }
    }

    private fun measureAndCache(index: Int, file: File) {
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, opts)
        if (opts.outWidth > 0 && opts.outHeight > 0) {
            measuredSizes[index] = PageSize(opts.outWidth, opts.outHeight)
        }
    }

    override fun close() {
        closed = true
        runCatching { zipReader?.close() }
        zipReader = null
        runCatching { windowDir.deleteRecursively() }
        pageFiles.clear()
        margins.clear()
    }

    companion object {
        private const val LOCAL_WINDOWS = "cbz_window"
        private const val REMOTE_WINDOWS = "reader_cache"

        /** The folders of every source, open or left behind by a previous session. */
        fun windows(context: Context): List<File> = listOf(LOCAL_WINDOWS, REMOTE_WINDOWS)
            .flatMap { File(context.cacheDir, it).listFiles().orEmpty().toList() }

        /** What was extracted from the downloaded file of a chapter. */
        fun deleteLocalWindows(context: Context, chapterId: Int) {
            windows(context)
                .filter { it.parentFile?.name == LOCAL_WINDOWS && it.name.startsWith("$chapterId-") }
                .forEach { it.deleteRecursively() }
        }
    }
}
