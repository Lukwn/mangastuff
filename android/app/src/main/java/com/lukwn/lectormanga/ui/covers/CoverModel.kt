package com.lukwn.lectormanga.ui.covers

import android.app.Application
import androidx.lifecycle.ViewModel
import com.lukwn.lectormanga.AppContainer
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.data.clips.Area
import com.lukwn.lectormanga.data.clips.Clip
import com.lukwn.lectormanga.data.covers.Volume
import com.lukwn.lectormanga.data.network.MangaDetail
import com.lukwn.lectormanga.ui.common.readable
import com.lukwn.lectormanga.ui.reader.clipping.PageRegion
import com.lukwn.lectormanga.ui.reader.clipping.encodeWebp
import java.io.File
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** The chosen picture as it arrives: the best [file] so far, null until something has. */
data class Picture(val key: String, val file: File? = null, val failed: Boolean = false)

sealed interface SaveState {
    data object Idle : SaveState
    data object Saving : SaveState
    data class Saved(val previous: String) : SaveState
    data class Failed(val message: String) : SaveState
}

data class CoverState(
    val manga: MangaDetail? = null,
    val mangaError: String? = null,
    /** Null while they are on their way, or after failing. */
    val volumes: List<Volume>? = null,
    val volumesFailed: Boolean = false,
    /** Those of this manga. */
    val clips: List<Clip> = emptyList(),
    val clipsLoaded: Boolean = false,
    val clipsFailed: Boolean = false,
    val picture: Picture? = null,
    val save: SaveState = SaveState.Idle,
)

/** What the picker loads and saves, kept through a rotation. */
class CoverModel : ViewModel() {
    // Given by the screen: the factory of AndroidViewModel keeps the first application it saw.
    private lateinit var container: AppContainer
    private lateinit var folder: File
    private val mutable = MutableStateFlow(CoverState())
    val state: StateFlow<CoverState> = mutable.asStateFlow()

    private var mangaId = 0
    private var loading: Job? = null
    private var saving: Job? = null

    fun start(application: Application, mangaId: Int) {
        if (this.mangaId != 0) return
        container = (application as LectorMangaApp).container
        folder = File(application.cacheDir, "cover-picker/${UUID.randomUUID()}")
        this.mangaId = mangaId
        loadManga()
        loadClips()
    }

    fun loadManga() {
        mutable.update { it.copy(mangaError = null) }
        container.appScope.launch {
            try {
                val manga = container.suwayomiApi.manga(mangaId)
                mutable.update { it.copy(manga = manga) }
                loadVolumes()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                mutable.update { it.copy(mangaError = e.readable()) }
            }
        }
    }

    fun loadVolumes() {
        val manga = mutable.value.manga ?: return
        mutable.update { it.copy(volumes = null, volumesFailed = false) }
        container.appScope.launch {
            try {
                val volumes = container.ownCovers.volumes(manga.id, manga.title, manga.meta)
                mutable.update { it.copy(volumes = volumes) }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                mutable.update { it.copy(volumesFailed = true) }
            }
        }
    }

    fun loadClips() {
        mutable.update { it.copy(clipsLoaded = false, clipsFailed = false) }
        container.appScope.launch {
            fun keep(all: List<Clip>, loaded: Boolean, failed: Boolean) {
                val own = all.filter { it.mangaId == mangaId }
                mutable.update { it.copy(clips = own, clipsLoaded = loaded, clipsFailed = failed) }
            }
            val cached = container.clips.cached()
            keep(cached, loaded = cached.any { it.mangaId == mangaId }, failed = false)
            try {
                keep(container.clips.refresh(), loaded = true, failed = false)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                keep(cached, loaded = true, failed = true)
            }
        }
    }

    /** Brings the picture of [source]; the same one again only with [retry] or after failing. */
    fun choose(source: CoverSource, retry: Boolean = false) {
        if (saving?.isActive == true) return
        val current = mutable.value.picture
        if (current?.key == source.key && !current.failed && !retry) return
        loading?.cancel()
        mutable.update { it.copy(picture = Picture(source.key), save = SaveState.Idle) }
        loading = container.appScope.launch(Dispatchers.IO) { load(source) }
    }

    private suspend fun load(source: CoverSource) {
        folder.mkdirs()
        folder.listFiles()?.forEach { it.delete() }

        fun show(file: File?, failed: Boolean = false) = mutable.update {
            if (it.picture?.key != source.key) it else it.copy(picture = Picture(source.key, file ?: it.picture.file, failed))
        }

        suspend fun fetch(path: String): File? = try {
            val file = File.createTempFile("picture", null, folder)
            container.ownCovers.download(path, file)
            file
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            null
        }

        // A copy: uploading the clipping deletes its file.
        val local = source.file?.takeIf { it.exists() }
            ?.let { runCatching { it.copyTo(File.createTempFile("picture", null, folder), overwrite = true) }.getOrNull() }
        currentCoroutineContext().ensureActive()
        if (local != null) {
            show(local)
            return
        }
        // Only a head start: failing, the full one is still coming.
        source.preview?.let { path -> fetch(path)?.let { show(it) } }
        val full = fetch(source.full)
        currentCoroutineContext().ensureActive()
        show(full, failed = full == null)
    }

    /** Frames the best file of the chosen picture as [framing], or goes back to the original with null. */
    fun save(previous: String, framing: Framing?) {
        if (mutable.value.save.let { it is SaveState.Saving || it is SaveState.Saved }) return
        mutable.update { it.copy(save = SaveState.Saving) }
        val pending = loading
        val covers = container.ownCovers
        saving = container.appScope.launch {
            val result = try {
                val image = framing?.let {
                    pending?.join()
                    withContext(Dispatchers.IO) { cut(checkNotNull(mutable.value.picture?.file), it) }
                }
                SaveState.Saved(covers.set(mangaId, previous, image))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                SaveState.Failed(e.readable())
            }
            mutable.update { it.copy(save = result) }
        }
    }

    /** From the file and only the framed part: the original is never decoded whole. */
    private fun cut(file: File, framing: Framing): ByteArray = PageRegion.open(file).use { page ->
        val size = FrameSize(page.width, page.height)
        val rect = sourceRect(size, framing)
        val export = exportSize(size, framing)
        val area = Area(
            x = (rect.x / page.width).toFloat(),
            y = (rect.y / page.height).toFloat(),
            width = (rect.width / page.width).toFloat(),
            height = (rect.height / page.height).toFloat(),
        )
        var bitmap = page.decode(area, export.width, export.height)
        // Rounding may leave it a pixel off.
        if (bitmap.width != export.width || bitmap.height != export.height) {
            val exact = android.graphics.Bitmap.createScaledBitmap(bitmap, export.width, export.height, true)
            bitmap.recycle()
            bitmap = exact
        }
        encodeWebp(bitmap, MAX_BYTES).bytes
    }

    override fun onCleared() {
        if (mangaId == 0) return
        val running = saving
        if (running?.isActive == true) {
            // It still needs the picture.
            running.invokeOnCompletion { folder.deleteRecursively() }
        } else {
            loading?.cancel()
            folder.deleteRecursively()
        }
    }

    private companion object {
        /** What the service takes for a cover. */
        const val MAX_BYTES = 1024 * 1024
    }
}
