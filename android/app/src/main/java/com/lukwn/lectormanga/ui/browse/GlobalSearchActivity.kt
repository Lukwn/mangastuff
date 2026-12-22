package com.lukwn.lectormanga.ui.browse

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.inputmethod.EditorInfo
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.GridLayoutManager
import com.google.android.material.chip.Chip
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.databinding.ActivityGlobalSearchBinding
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit

class GlobalSearchActivity : AppCompatActivity() {

    private lateinit var binding: ActivityGlobalSearchBinding
    private val container get() = (application as LectorMangaApp).container

    private lateinit var adapter: MangaCardAdapter
    private var searchJob: Job? = null
    private var onlyPinned = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityGlobalSearchBinding.inflate(layoutInflater)
        setContentView(binding.root)
        WindowInsetsHelper.applyEdgeToEdge(
            activity = this,
            root = binding.root,
            topView = binding.topBar,
        )

        binding.btnBack.setOnClickListener { finish() }

        val cols = if (resources.configuration.screenWidthDp >= 600) 5 else 3
        adapter = MangaCardAdapter { card ->
            val id = card.key.toIntOrNull() ?: return@MangaCardAdapter
            startActivity(MangaDetailActivity.createIntent(this, id, card.title, card.coverUrl))
        }
        binding.recycler.layoutManager = GridLayoutManager(this, cols)
        binding.recycler.adapter = adapter

        val initialQuery = intent.getStringExtra(EXTRA_QUERY).orEmpty()
        val altTitles = intent.getStringArrayListExtra(EXTRA_ALT_TITLES).orEmpty()

        binding.searchInput.setText(initialQuery)
        if (altTitles.size > 1) {
            altTitles.forEach { title ->
                val chip = Chip(this).apply {
                    text = title
                    setOnClickListener {
                        binding.searchInput.setText(title)
                        runSearch(title)
                    }
                }
                binding.altTitlesGroup.addView(chip)
            }
        }

        onlyPinned = container.prefs.pinnedSourceIds.isNotEmpty()
        binding.scopeChips.check(if (onlyPinned) R.id.chip_pinned else R.id.chip_all)
        binding.scopeChips.setOnCheckedStateChangeListener { _, checkedIds ->
            onlyPinned = checkedIds.firstOrNull() == R.id.chip_pinned
            val q = binding.searchInput.text?.toString()?.trim().orEmpty()
            if (q.isNotEmpty()) runSearch(q)
        }

        binding.btnSearch.setOnClickListener {
            val q = binding.searchInput.text?.toString()?.trim().orEmpty()
            if (q.isNotEmpty()) runSearch(q)
        }
        binding.searchInput.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_SEARCH) {
                val q = binding.searchInput.text?.toString()?.trim().orEmpty()
                if (q.isNotEmpty()) runSearch(q)
                true
            } else {
                false
            }
        }

        if (initialQuery.isNotBlank()) runSearch(initialQuery)
    }

    private fun runSearch(query: String) {
        searchJob?.cancel()
        searchJob = lifecycleScope.launch {
            binding.statusText.text = "Buscando fuentes…"
            adapter.submitList(emptyList())

            val allSources = runCatching { container.suwayomiApi.sources() }.getOrNull().orEmpty()
            val pinned = container.prefs.pinnedSourceIds
            val langs = container.prefs.selectedLanguages
            val targets = allSources.filter { src ->
                if (onlyPinned && pinned.isNotEmpty()) src.id in pinned
                else langs.isEmpty() || src.lang in langs
            }

            if (targets.isEmpty()) {
                binding.statusText.text = "No hay fuentes disponibles para buscar."
                return@launch
            }

            val sem = Semaphore(4)
            val aggregated = ArrayList<Pair<String, MangaCard>>()
            var done = 0
            binding.statusText.text = "Buscando en ${targets.size} fuentes…"

            coroutineScope {
                targets.map { src ->
                    async {
                        sem.withPermit {
                            val res = runCatching {
                                container.suwayomiApi.fetchSourceManga(src.id, "SEARCH", 1, query)
                            }.getOrNull()
                            done++
                            if (res != null && res.mangas.isNotEmpty()) {
                                synchronized(aggregated) {
                                    res.mangas.take(12).forEach { aggregated.add(src.displayName to it) }
                                }
                                runOnUiThread {
                                    binding.statusText.text = "Buscando… ($done/${targets.size}) · ${aggregated.size} resultados"
                                    adapter.submitList(
                                        aggregated.map { (srcName, m) ->
                                            UiMangaCard(
                                                key = m.id.toString(),
                                                title = m.title,
                                                subtitle = srcName,
                                                coverUrl = container.suwayomiApi.resolveUrl(m.thumbnailUrl),
                                                secondaryBadge = if (m.inLibrary) "En bibl." else null,
                                            )
                                        },
                                    )
                                }
                            } else {
                                runOnUiThread {
                                    binding.statusText.text = "Buscando… ($done/${targets.size}) · ${aggregated.size} resultados"
                                }
                            }
                        }
                    }
                }.awaitAll()
            }

            binding.statusText.text = "Listo · ${aggregated.size} resultados en ${targets.size} fuentes"
        }
    }

    companion object {
        private const val EXTRA_QUERY = "query"
        private const val EXTRA_ALT_TITLES = "alt_titles"

        fun createIntent(context: Context, query: String, altTitles: List<String> = emptyList()): Intent =
            Intent(context, GlobalSearchActivity::class.java).apply {
                putExtra(EXTRA_QUERY, query)
                putStringArrayListExtra(EXTRA_ALT_TITLES, ArrayList(altTitles))
            }
    }
}
