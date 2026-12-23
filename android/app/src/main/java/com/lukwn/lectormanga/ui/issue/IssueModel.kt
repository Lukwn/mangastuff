package com.lukwn.lectormanga.ui.issue

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lukwn.lectormanga.AppContainer
import com.lukwn.lectormanga.data.library.IssueRepository
import com.lukwn.lectormanga.ui.common.readable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** The issue on screen, kept while the screen turns. */
class IssueModel : ViewModel() {
    data class State(
        val current: IssueRepository.Current? = null,
        /** False until it is known whether there is an issue. */
        val loaded: Boolean = false,
        val error: String? = null,
    )

    private val mutable = MutableStateFlow(State())
    val state = mutable.asStateFlow()

    private var loading: Job? = null
    private var asking: Job? = null
    /** Chapters whose pages have been asked for. */
    private val asked = HashSet<Int>()

    /** The one already known, opened, while it is loaded again. */
    fun start(container: AppContainer) {
        if (state.value.loaded) return
        container.issues.last?.let { mutable.value = State(container.issues.open(it), loaded = true) }
    }

    fun load(container: AppContainer) {
        if (loading?.isActive == true) return
        loading = viewModelScope.launch {
            try {
                val found = container.issues.current(container.suwayomiApi.libraryMangas())
                mutable.value = State(found?.let(container.issues::open), loaded = true)
                askForPages(container)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // What is already on screen stays.
                if (state.value.current == null) mutable.value = State(loaded = true, error = e.readable())
            }
        }
    }

    /** One at a time: it says how long the issue is, and warms up the source. */
    private fun askForPages(container: AppContainer) {
        if (asking?.isActive == true) return
        val missing = state.value.current?.issue?.series.orEmpty()
            .flatMap { it.chapters }
            .filter { it.pageCount <= 0 && asked.add(it.id) }
        asking = viewModelScope.launch {
            for (chapter in missing) {
                val count = try {
                    container.suwayomiApi.fetchChapterPages(chapter.id).let { it.chapter?.pageCount ?: it.pages.size }
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    continue
                }
                if (count <= 0) continue
                container.issues.setPageCount(chapter.id, count)
                mutable.value = state.value.copy(current = container.issues.last ?: state.value.current)
            }
        }
    }
}
