package com.lukwn.lectormanga.ui.browse

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.LocaleList
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.databinding.ActivityGlobalSearchBinding
import com.lukwn.lectormanga.ui.common.Dialogs
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.common.onSearch
import com.lukwn.lectormanga.ui.common.setUpCoverGrid
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit

class GlobalSearchActivity : FragmentActivity() {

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

        adapter = MangaCardAdapter { card ->
            val id = card.key.toIntOrNull() ?: return@MangaCardAdapter
            startActivity(MangaDetailActivity.createIntent(this, id, card.title, card.coverUrl))
        }
        binding.recycler.setUpCoverGrid(adapter)

        val initialQuery = intent.getStringExtra(EXTRA_QUERY).orEmpty()
        val altTitles = intent.getStringArrayListExtra(EXTRA_ALT_TITLES).orEmpty()

        binding.searchInput.setText(initialQuery)
        if (altTitles.size > 1) {
            binding.altTitlesScroll.visibility = View.VISIBLE
            altTitles.forEach { title ->
                val chip = Button(this, null, 0, R.style.Chip).apply {
                    text = title
                    setOnClickListener {
                        binding.searchInput.setText(title)
                        runSearch(title)
                    }
                }
                binding.altTitlesGroup.addView(chip, ViewGroup.LayoutParams.WRAP_CONTENT, resources.getDimensionPixelSize(R.dimen.chip_height))
            }
        }

        onlyPinned = container.prefs.pinnedSourceIds.isNotEmpty()
        binding.scopeChips.check(if (onlyPinned) R.id.chip_pinned else R.id.chip_all)
        binding.scopeChips.onChecked = { id ->
            onlyPinned = id == R.id.chip_pinned
            searchAgain()
        }

        binding.searchInput.onSearch { if (it.isNotEmpty()) runSearch(it) }

        if (initialQuery.isNotBlank()) runSearch(initialQuery) else binding.searchInput.requestFocus()
    }

    private fun searchAgain() {
        val query = binding.searchInput.text?.toString()?.trim().orEmpty()
        if (query.isNotEmpty()) runSearch(query)
    }

    private fun wantedLanguages(): List<String> {
        val device = LocaleList.getDefault()
        return listOfNotNull(container.prefs.searchLanguage) +
            List(device.size()) { device[it].toLanguageTag() } + "en" + "all"
    }

    /** Only when some site is installed in several languages. */
    private fun showLanguageChip(languages: List<String>) {
        binding.chipLanguage.visibility = if (languages.size > 1) View.VISIBLE else View.GONE
        val current = pickLanguage(languages, wantedLanguages()) ?: return
        binding.chipLanguage.text = getString(R.string.search_language, FormatUtils.languageName(current))
        binding.chipLanguage.setOnClickListener {
            val sorted = languages.sortedBy(FormatUtils::languageName)
            Dialogs.builder(this)
                .setTitle(R.string.search_language_title)
                .setSingleChoiceItems(
                    sorted.map(FormatUtils::languageName).toTypedArray(),
                    sorted.indexOf(current),
                ) { dialog, which ->
                    container.prefs.searchLanguage = sorted[which]
                    dialog.dismiss()
                    searchAgain()
                }
                .setNegativeButton(R.string.action_close, null)
                .show()
        }
    }

    private fun runSearch(query: String) {
        searchJob?.cancel()
        searchJob = lifecycleScope.launch {
            binding.statusText.text = "Buscando fuentes…"
            adapter.submitList(emptyList())

            val allSources = runCatching { container.suwayomiApi.sources() }.getOrNull().orEmpty()
            val pinned = container.prefs.pinnedSourceIds
            val langs = container.prefs.selectedLanguages
            val targets = if (onlyPinned && pinned.isNotEmpty()) {
                showLanguageChip(emptyList())
                allSources.filter { it.id in pinned }
            } else {
                val sites = onePerSite(allSources.filter { langs.isEmpty() || it.lang in langs }, wantedLanguages())
                showLanguageChip(sites.languages)
                sites.sources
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
