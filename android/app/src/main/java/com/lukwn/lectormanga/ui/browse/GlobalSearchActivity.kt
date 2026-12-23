package com.lukwn.lectormanga.ui.browse

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.LocaleList
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.SourceItem
import com.lukwn.lectormanga.databinding.ActivityGlobalSearchBinding
import com.lukwn.lectormanga.ui.common.Dialogs
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.common.kept
import com.lukwn.lectormanga.ui.common.onSearch
import com.lukwn.lectormanga.ui.home.HomeAdapter
import com.lukwn.lectormanga.ui.home.HomeRow
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit

class GlobalSearchActivity : FragmentActivity() {

    private lateinit var binding: ActivityGlobalSearchBinding
    private val container get() = (application as LectorMangaApp).container

    private lateinit var adapter: HomeAdapter
    /** The best matches on screen, by the key of their card. */
    private var matches: Map<String, MangaMatch> = emptyMap()
    /** Sources that have not answered yet. */
    private var pending = 0
    private val model by lazy { ViewModelProvider(this)[GlobalSearchModel::class.java] }
    private var lastQuery by kept(::model, GlobalSearchModel::lastQuery)
    private var searchJob: Job? = null
    private var onlyPinned by kept(::model, GlobalSearchModel::onlyPinned)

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

        binding.recycler.layoutManager = LinearLayoutManager(this)
        binding.recycler.itemAnimator = null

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

        val retained = lastQuery.isNotEmpty()
        if (!retained) onlyPinned = container.prefs.pinnedSourceIds.isNotEmpty()
        binding.scopeChips.check(if (onlyPinned) R.id.chip_pinned else R.id.chip_all)
        binding.scopeChips.onChecked = { id ->
            onlyPinned = id == R.id.chip_pinned
            searchAgain()
        }

        binding.searchInput.onSearch { if (it.isNotEmpty()) runSearch(it) }

        when {
            retained -> showRetained()
            initialQuery.isNotBlank() -> runSearch(initialQuery)
            else -> binding.searchInput.requestFocus()
        }
    }

    /** After a rotation: what had answered at once, so the list finds its place, and ask only the rest. */
    private fun showRetained() {
        // The sources were not even known yet.
        if (model.targets.isEmpty()) return runSearch(lastQuery)
        showAdapter()
        showLanguageChip(model.languages)
        searchJob = lifecycleScope.launch { ask(lastQuery) }
    }

    private fun showAdapter() {
        adapter = newAdapter()
        binding.recycler.adapter = adapter
        matches = emptyMap()
        pending = 0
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
        lastQuery = query
        model.targets = emptyList()
        model.languages = emptyList()
        model.found.clear()
        model.waited = false
        // A new list, so the shelves do not come back scrolled as in the previous search.
        showAdapter()
        searchJob = lifecycleScope.launch {
            binding.statusText.text = "Buscando fuentes…"

            val allSources = orNull { container.suwayomiApi.sources() }.orEmpty()
            val pinned = container.prefs.pinnedSourceIds
            val langs = container.prefs.selectedLanguages
            val targets = if (onlyPinned && pinned.isNotEmpty()) {
                showLanguageChip(emptyList())
                allSources.filter { it.id in pinned }
            } else {
                val sites = onePerSite(allSources.filter { langs.isEmpty() || it.lang in langs }, wantedLanguages())
                model.languages = sites.languages
                showLanguageChip(sites.languages)
                sites.sources
            }

            if (targets.isEmpty()) {
                binding.statusText.text = "No hay fuentes disponibles para buscar."
                return@launch
            }

            model.targets = targets
            ask(query)
        }
    }

    /** Asks the targets that have not answered yet. */
    private suspend fun ask(query: String) {
        val targets = model.targets
        val found = model.found
        fun total() = found.values.sumOf { it.size }
        fun done() {
            binding.statusText.text = "Listo · ${total()} resultados en ${targets.size} fuentes"
        }
        val missing = targets.filter { it.id !in found }
        binding.statusText.text = if (found.isEmpty()) {
            "Buscando en ${targets.size} fuentes…"
        } else {
            "Buscando… (${found.size}/${targets.size}) · ${total()} resultados"
        }
        if (missing.isEmpty()) done()
        render(query, targets, found, model.waited)
        if (missing.isEmpty()) return

        val sem = Semaphore(4)
        coroutineScope {
            val grace = launch {
                if (model.waited) return@launch
                delay(GRACE_MS)
                model.waited = true
                render(query, targets, found, model.waited)
            }
            missing.map { src ->
                launch {
                    sem.withPermit {
                        val res = orNull { container.suwayomiApi.fetchSourceManga(src.id, "SEARCH", 1, query) }
                        found[src.id] = sortByRelevance(res?.mangas.orEmpty(), query)
                        binding.statusText.text = "Buscando… (${found.size}/${targets.size}) · ${total()} resultados"
                        render(query, targets, found, model.waited)
                    }
                }
            }.joinAll()
            grace.cancel()
        }
        done()
    }

    /** Null on failure; a cancelled search stops here instead of going on. */
    private suspend fun <T> orNull(request: suspend () -> T): T? =
        try {
            request()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            null
        }

    private fun render(
        query: String,
        targets: List<SourceItem>,
        found: Map<String, List<MangaCard>>,
        waited: Boolean,
    ) {
        pending = targets.size - found.size
        val withHits = targets.filter { !found[it.id].isNullOrEmpty() }
        // With a single source its own shelf, already sorted by similarity, says the same.
        val best = if (targets.size > 1) bestMatches(withHits.map { it to found.getValue(it.id) }, query) else emptyList()
        matches = best.associateBy { MATCH_KEY + it.key }
        (supportFragmentManager.findFragmentByTag(MatchSourcesSheet.TAG) as? MatchSourcesSheet)?.let { sheet ->
            // A title can fall out of the best ones: its sheet still has to count who is missing.
            sheet.update(matches[MATCH_KEY + sheet.matchKey], pending)
        }

        val rows = buildList {
            if (targets.size > 1 && (best.isNotEmpty() || pending > 0)) {
                add(HomeRow.Title(getString(R.string.search_best_matches)))
                val cards = matchShelf(best.map(::matchCard), pending, waited) { UiMangaCard("$PENDING_KEY$it", "") }
                add(HomeRow.Shelf("matches", cards, inLibrary = false))
                if (withHits.isNotEmpty()) add(HomeRow.Title(getString(R.string.search_by_source)))
            }
            withHits.forEach { source ->
                add(
                    HomeRow.Title(
                        source.displayName,
                        HomeRow.Action.OpenSource(source),
                        HomeRow.Title.Size.SMALL,
                        id = source.id,
                    ),
                )
                val cards = found.getValue(source.id).distinctBy { it.id }.take(MAX_PER_SOURCE)
                add(HomeRow.Shelf("source:${source.id}", cards.map(::mangaCard), inLibrary = false))
            }
            if (pending > 0) {
                add(HomeRow.Loading)
            } else {
                val without = targets.filter { it !in withHits }
                if (without.isNotEmpty()) {
                    add(HomeRow.Message(getString(R.string.search_without_results, without.joinToString { it.displayName })))
                }
            }
        }

        // Before the first layout the place is still to be restored.
        val atTop = binding.recycler.isLaidOut && !binding.recycler.canScrollVertically(-1)
        adapter.submitList(rows) {
            // The list keeps in place what was on screen, so what arrives above would not be seen.
            if (atTop) (binding.recycler.layoutManager as LinearLayoutManager).scrollToPositionWithOffset(0, 0)
        }
    }

    private fun mangaCard(manga: MangaCard) = UiMangaCard(
        key = manga.id.toString(),
        title = manga.title,
        coverUrl = container.suwayomiApi.resolveUrl(manga.thumbnailUrl),
        secondaryBadge = if (manga.inLibrary) "En bibl." else null,
    )

    private fun matchCard(match: MangaMatch): UiMangaCard {
        val (manga, source) = match.entries.first()
        return mangaCard(manga).copy(
            key = MATCH_KEY + match.key,
            title = match.title,
            subtitle = if (match.sourceCount > 1) {
                getString(R.string.search_in_sources, match.sourceCount)
            } else {
                source.displayName
            },
        )
    }

    private fun newAdapter() = HomeAdapter(onOpen = { card, _ -> openCard(card) }, onAction = ::runAction)

    private fun openCard(card: UiMangaCard) {
        val match = matches[card.key]
        if (match != null && match.entries.size > 1) {
            MatchSourcesSheet.show(supportFragmentManager, match, pending)
            return
        }
        val id = match?.entries?.first()?.manga?.id ?: card.key.toIntOrNull() ?: return
        startActivity(MangaDetailActivity.createIntent(this, id, card.title, card.coverUrl))
    }

    private fun runAction(action: HomeRow.Action) {
        val source = (action as? HomeRow.Action.OpenSource)?.source ?: return
        startActivity(
            SourceCatalogActivity.createIntent(this, source.id, source.displayName, source.supportsLatest, lastQuery),
        )
    }

    companion object {
        private const val MATCH_KEY = "match:"
        private const val PENDING_KEY = "pending:"
        /** How long the best matches wait for the slower sources. */
        private const val GRACE_MS = 2500L
        private const val MAX_PER_SOURCE = 20
        private const val EXTRA_QUERY = "query"
        private const val EXTRA_ALT_TITLES = "alt_titles"

        fun createIntent(context: Context, query: String, altTitles: List<String> = emptyList()): Intent =
            Intent(context, GlobalSearchActivity::class.java).apply {
                putExtra(EXTRA_QUERY, query)
                putStringArrayListExtra(EXTRA_ALT_TITLES, ArrayList(altTitles))
            }
    }
}

/** The search on screen and what has answered it, kept across a rotation. */
internal class GlobalSearchModel : ViewModel() {
    var lastQuery = ""
    var onlyPinned = false
    var targets: List<SourceItem> = emptyList()
    var languages: List<String> = emptyList()
    /** By source id, once it has answered; empty if it failed. */
    val found = HashMap<String, List<MangaCard>>()
    var waited = false
}
