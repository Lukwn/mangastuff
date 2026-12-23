package com.lukwn.lectormanga.ui.author

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lukwn.lectormanga.AppContainer
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.data.discover.Authors
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.StaffPage
import com.lukwn.lectormanga.data.network.StaffRef
import com.lukwn.lectormanga.ui.common.readable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch

/** What the author page has been told, kept across a rotation so nothing is asked again. */
class AuthorModel : ViewModel() {
    /** Null until the manga's staff has arrived; empty if AniList has nobody for it. */
    var creators: List<StaffRef>? = null
        private set
    var selected = 0
        private set
    var library: List<MangaCard> = emptyList()
        private set
    var mediaId: Int? = null
        private set
    var mangaCover: String? = null
        private set
    var error: String? = null
        private set
    private val pages = HashMap<Int, StaffPage>()

    /** Changes every time there is something new to show. */
    val changes = MutableStateFlow(0)
    private var loading: Job? = null

    val page: StaffPage? get() = creators?.getOrNull(selected)?.let { pages[it.id] }

    private lateinit var container: AppContainer
    private var mangaId = 0
    private var authorName: String? = null

    fun start(container: AppContainer, mangaId: Int, authorName: String?) {
        if (this::container.isInitialized) return
        this.container = container
        this.mangaId = mangaId
        this.authorName = authorName
        load()
    }

    fun select(index: Int) {
        if (index == selected) return
        selected = index
        load()
    }

    fun load() {
        loading?.cancel()
        error = null
        changed()
        loading = viewModelScope.launch {
            try {
                if (creators == null) {
                    val manga = container.suwayomiApi.manga(mangaId)
                    mangaCover = container.suwayomiApi.resolveUrl(manga.cover)
                    library = container.suwayomiApi.libraryMangas()
                    val id = container.recommendations.aniListId(mangaId, manga.title, manga.meta)
                    mediaId = id
                    val found = if (id == null) emptyList() else Authors.creatorsOf(container.aniListApi.fetchMangaStaff(id))
                    selected = Authors.indexOfNamed(found, authorName)
                    creators = found
                    changed()
                }
                val creator = creators?.getOrNull(selected) ?: return@launch
                if (creator.id !in pages) pages[creator.id] = container.aniListApi.fetchStaff(creator.id)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.readable()
            }
            changed()
        }
    }

    /** On coming back: what was read meanwhile. */
    fun refreshLibrary() {
        if (creators == null) return
        viewModelScope.launch {
            library = runCatching { container.suwayomiApi.libraryMangas() }.getOrNull() ?: return@launch
            changed()
        }
    }

    private fun changed() {
        changes.value++
    }
}
