package com.lukwn.lectormanga.ui.ending

import android.app.Application
import androidx.lifecycle.ViewModel
import com.lukwn.lectormanga.AppContainer
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.data.clips.Clip
import com.lukwn.lectormanga.data.covers.Volume
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.data.discover.LibraryIndex
import com.lukwn.lectormanga.data.discover.StoryKind
import com.lukwn.lectormanga.data.discover.storyOf
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.MangaDetail
import com.lukwn.lectormanga.ui.common.readable
import com.lukwn.lectormanga.ui.covers.localesOf
import java.time.LocalDateTime
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** How long the art waits for the volume covers before settling for the manga's own. */
private const val ART_WAIT_MS = 1500L
/** The big suggestion is looked for in the library among this many. */
private const val BIG_CANDIDATES = 10
private const val SMALL_PICKS = 4

/** What goes on top: [path] as the server gives it, of a volume or of the manga itself. */
data class Art(val path: String?, val fromVolume: Boolean)

/** [manga] is set when it is already in the library (and not started); [continues] for a sequel. */
data class Pick(val media: DiscoverMedia, val manga: MangaCard?, val continues: Boolean = false)

data class Picks(val big: Pick?, val rest: List<Pick>)

/** Everything but the manga and its chapters is null while on its way, and empty after failing. */
data class EndingState(
    val manga: MangaDetail? = null,
    val chapters: List<Chapter>? = null,
    val error: String? = null,
    val art: Art? = null,
    val volumes: List<Volume>? = null,
    val clips: List<Clip>? = null,
    val picks: Picks? = null,
)

/** What the closing page asks for, kept through a rotation. */
class EndingModel : ViewModel() {
    // Given by the screen, as in CoverModel.
    private lateinit var container: AppContainer
    private var mangaId = 0
    private var justRead: Int? = null
    private var suggestions: Job? = null

    private val mutable = MutableStateFlow(EndingState())
    val state: StateFlow<EndingState> = mutable.asStateFlow()

    val now: LocalDateTime = LocalDateTime.now()
    /** The volume opened by hand. */
    var openVolume: Int? = null
    /** The entrance is played once. */
    var entered = false

    fun start(application: Application, mangaId: Int, justRead: Int?) {
        if (this.mangaId != 0) return
        container = (application as LectorMangaApp).container
        this.mangaId = mangaId
        this.justRead = justRead
        load()
    }

    fun load() {
        mutable.update { it.copy(error = null) }
        container.appScope.launch {
            try {
                val manga = container.suwayomiApi.manga(mangaId)
                val chapters = container.progress.chapters(mangaId)
                mutable.update { it.copy(manga = manga, chapters = chapters) }
                if (isSeriesFinished(manga.status, chapters, justRead)) loadExtras(manga)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                mutable.update { it.copy(error = e.readable()) }
            }
        }
    }

    /** Its cover was changed. */
    fun reloadManga() {
        container.appScope.launch {
            val manga = orNull { container.suwayomiApi.manga(mangaId) } ?: return@launch
            mutable.update {
                val art = if (it.art?.fromVolume == false) Art(manga.cover, false) else it.art
                it.copy(manga = manga, art = art)
            }
        }
    }

    fun artFailed() {
        mutable.update { if (it.art?.fromVolume == true) it.copy(art = Art(it.manga?.cover, false)) else it }
    }

    private fun loadExtras(manga: MangaDetail) {
        container.appScope.launch {
            delay(ART_WAIT_MS)
            decideArt(emptyList())
        }
        container.appScope.launch {
            val volumes = orNull { container.ownCovers.volumes(manga.id, manga.title, manga.meta) }.orEmpty()
            decideArt(volumes)
            mutable.update { it.copy(volumes = volumes) }
        }
        container.appScope.launch {
            val cached = orNull { container.clips.cached() }.orEmpty()
            val all = orNull { container.clips.refresh() } ?: cached
            mutable.update { state -> state.copy(clips = all.filter { it.mangaId == mangaId }) }
        }
        suggestions = container.appScope.launch { loadPicks(manga) }
    }

    /** Once, so that a picture is never swapped for another. */
    private fun decideArt(volumes: List<Volume>) {
        mutable.update {
            if (it.art != null) return@update it
            val locale = localesOf(volumes).firstOrNull()
            val last = volumes.lastOrNull { volume -> volume.covers.isNotEmpty() }
            val cover = last?.covers?.firstOrNull { item -> item.locale == locale } ?: last?.covers?.firstOrNull()
            it.copy(art = if (cover != null) Art(cover.imageUrl, true) else Art(it.manga?.cover, false))
        }
    }

    /** A sequel if there is one, and what AniList readers recommend; nothing hidden or already begun. */
    private suspend fun loadPicks(manga: MangaDetail) {
        val recommendations = container.recommendations
        // Without the list, nothing is hidden.
        if (!recommendations.hiddenLoaded) orNull { recommendations.refreshHidden() }
        val found = orNull {
            val extras = recommendations.relatedTo(manga.id, manga.title, manga.meta)
            if (extras.recommendations.isEmpty() && extras.relations.isEmpty()) return@orNull null
            extras to LibraryIndex(container.suwayomiApi.libraryMangas(), System.currentTimeMillis() / 1000L)
        }
        if (found == null) {
            mutable.update { it.copy(picks = Picks(null, emptyList())) }
            return
        }
        val (extras, library) = found
        val sequels = storyOf(extras.relations) { library.contains(it) }
            .firstOrNull { it.kind == StoryKind.SEQUEL }?.media.orEmpty()
        recommendations.hidden.collect { hidden ->
            fun pick(media: DiscoverMedia): Pick? {
                val owned = library.matching(media)
                val started = owned != null && (owned.lastReadAt() > 0 || owned.latestReadChapter != null)
                return if (media.id in hidden || started || owned?.id == manga.id) null else Pick(media, owned)
            }
            val picks = extras.recommendations.mapNotNull(::pick)
            val sequel = sequels.firstNotNullOfOrNull(::pick)?.copy(continues = true)
            val big = sequel ?: picks.take(BIG_CANDIDATES).firstOrNull { it.manga != null } ?: picks.firstOrNull()
            val rest = picks.filter { it.media.id != big?.media?.id }.take(SMALL_PICKS)
            mutable.update { state -> state.copy(picks = Picks(big, rest)) }
        }
    }

    private suspend fun <T> orNull(block: suspend () -> T): T? = try {
        block()
    } catch (e: CancellationException) {
        throw e
    } catch (_: Exception) {
        null
    }

    override fun onCleared() {
        suggestions?.cancel()
    }
}
