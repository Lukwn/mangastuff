package com.lukwn.lectormanga.data.library

import com.lukwn.lectormanga.data.network.MetaEntry
import com.lukwn.lectormanga.data.network.SuwayomiApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

class BatchRepository(private val api: SuwayomiApi) {
    private val written = MutableStateFlow(0)

    /** Counts the sizes written, so that the screens underneath load again. */
    val changes = written.asStateFlow()

    suspend fun set(mangaId: Int, size: Int) {
        // Suwayomi skips series with something unread or not started: they would never gather.
        if (size > 0 && api.updateExclusions().any) api.searchEverySeries()
        val value = if (size > 0) size.toString() else ""
        api.setMangaMetas(mapOf(mangaId to MetaEntry(BATCH_META, value)))
        written.update { it + 1 }
    }
}
