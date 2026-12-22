package com.lukwn.lectormanga.ui.home

import android.content.Intent
import android.os.Bundle
import android.os.Parcelable
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.children
import androidx.fragment.app.Fragment
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.button.MaterialButton
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.discover.DiscoverGenres
import com.lukwn.lectormanga.data.discover.LibraryIndex
import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.discover.Recommender
import com.lukwn.lectormanga.data.network.DiscoverHomeData
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.databinding.FragmentHomeBinding
import com.lukwn.lectormanga.ui.browse.GlobalSearchActivity
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.common.toUiCard
import com.lukwn.lectormanga.ui.history.HistoryActivity
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch

class HomeFragment : Fragment() {

    private var _binding: FragmentHomeBinding? = null
    private val binding get() = _binding!!
    private val container get() = (requireActivity().application as LectorMangaApp).container

    private lateinit var downloadedAdapter: MangaCardAdapter
    private lateinit var continueAdapter: MangaCardAdapter
    private lateinit var browseAdapter: MangaCardAdapter

    private var selectedOrigin: String = "ALL"
    private var selectedStatus: String = "ALL"
    private var selectedGenres: Set<String> = emptySet()
    private var browseSort: String? = null
    private var browsePage: Int = 1
    private var browseHasNext: Boolean = false
    private val browseItems = ArrayList<DiscoverMedia>()
    private var selectedTags: Set<String> = emptySet()

    private var library: List<MangaCard> = emptyList()
    private var discover: DiscoverHomeData? = null
    private var personal: RecommendationRepository.Personal? = null
    private var personalJob: Job? = null

    /** Fallback of «Para ti» for a library with too little to go on. */
    private var genreShelf: GenreShelf? = null

    private class GenreShelf(val origin: String, val genres: List<String>, val items: List<DiscoverMedia>)

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = FragmentHomeBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        selectedOrigin = container.prefs.homeOrigin
        binding.originChips.check(
            when (selectedOrigin) {
                "JP" -> R.id.chip_origin_jp
                "KR" -> R.id.chip_origin_kr
                "CN" -> R.id.chip_origin_cn
                else -> R.id.chip_origin_all
            },
        )

        binding.searchBar.setOnClickListener {
            startActivity(GlobalSearchActivity.createIntent(requireContext(), ""))
        }

        downloadedAdapter = MangaCardAdapter(fixedWidthDp = 128) { card ->
            val id = card.key.toIntOrNull() ?: return@MangaCardAdapter
            startActivity(MangaDetailActivity.createIntent(requireContext(), id, card.title, card.coverUrl))
        }
        binding.rvDownloaded.layoutManager = LinearLayoutManager(requireContext(), LinearLayoutManager.HORIZONTAL, false)
        binding.rvDownloaded.adapter = downloadedAdapter

        continueAdapter = MangaCardAdapter(fixedWidthDp = 128) { card ->
            val id = card.key.toIntOrNull() ?: return@MangaCardAdapter
            startActivity(MangaDetailActivity.createIntent(requireContext(), id, card.title, card.coverUrl))
        }
        binding.rvContinue.layoutManager = LinearLayoutManager(requireContext(), LinearLayoutManager.HORIZONTAL, false)
        binding.rvContinue.adapter = continueAdapter

        val cols = if (resources.configuration.screenWidthDp >= 600) 5 else 3
        browseAdapter = MangaCardAdapter { card ->
            val item = browseItems.find { it.id.toString() == card.key } ?: return@MangaCardAdapter
            openPreview(item)
        }
        binding.rvDiscoverBrowse.layoutManager = GridLayoutManager(requireContext(), cols)
        binding.rvDiscoverBrowse.adapter = browseAdapter

        binding.originChips.setOnCheckedStateChangeListener { _, checkedIds ->
            val origin = when (checkedIds.firstOrNull()) {
                R.id.chip_origin_jp -> "JP"
                R.id.chip_origin_kr -> "KR"
                R.id.chip_origin_cn -> "CN"
                else -> "ALL"
            }
            if (origin != selectedOrigin) {
                selectedOrigin = origin
                container.prefs.homeOrigin = origin
                discover = null
                reloadDiscover(resetBrowse = true)
            }
        }

        binding.btnHistory.setOnClickListener {
            startActivity(Intent(requireContext(), HistoryActivity::class.java))
        }
        binding.btnDiscoverFilters.setOnClickListener { showFiltersDialog() }
        binding.btnLoadMoreDiscover.setOnClickListener { loadBrowsePage(browsePage + 1, append = true) }
        binding.swipeRefresh.setOnRefreshListener { loadAll() }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                container.db.localLibraryDao().observeDownloadedSummaries().collect { list ->
                    if (list.isEmpty()) {
                        binding.sectionDownloaded.visibility = View.GONE
                    } else {
                        binding.sectionDownloaded.visibility = View.VISIBLE
                        downloadedAdapter.submitList(
                            list.map {
                                UiMangaCard(
                                    key = it.id.toString(),
                                    title = it.title,
                                    coverFilePath = it.coverLocalPath,
                                    coverUrl = container.suwayomiApi.resolveUrl(it.thumbnailUrl),
                                    unreadBadge = if (it.unreadCount > 0) it.unreadCount.toString() else null,
                                    secondaryBadge = FormatUtils.formatBytes(it.totalBytes),
                                )
                            },
                        )
                    }
                }
            }
        }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                container.recommendations.hidden.drop(1).collect {
                    renderShelves()
                    renderBrowse()
                }
            }
        }

        loadAll()
    }

    private fun loadAll() {
        binding.swipeRefresh.isRefreshing = false
        val isOffline = container.prefs.offlineMode
        binding.offlineBanner.visibility = if (isOffline) View.VISIBLE else View.GONE

        if (!isOffline) {
            loadLibrary()
        } else {
            binding.sectionContinue.visibility = View.GONE
        }
        reloadDiscover(resetBrowse = true)
    }

    private fun loadLibrary() {
        viewLifecycleOwner.lifecycleScope.launch {
            runCatching { container.suwayomiApi.libraryMangas() }
                .onSuccess { mangas ->
                    if (_binding == null) return@onSuccess
                    binding.offlineBanner.visibility = View.GONE
                    library = mangas
                    loadPersonal()

                    val started = mangas.filter { (it.latestReadChapter?.lastReadAt?.toLongOrNull() ?: 0L) > 0L }
                    val recent = started
                        .filter { it.unreadCount > 0 }
                        .sortedByDescending { it.latestReadChapter?.lastReadAt?.toLongOrNull() ?: 0L }
                        .take(16)
                    // With everything read there is nothing to continue, but there is history.
                    binding.sectionContinue.visibility = if (started.isEmpty()) View.GONE else View.VISIBLE
                    continueAdapter.submitList(recent.map { toUiCard(it) })
                }
                .onFailure {
                    if (_binding != null) {
                        binding.offlineBanner.visibility = View.VISIBLE
                        binding.sectionContinue.visibility = View.GONE
                    }
                }
        }
    }

    /** An extra over the other shelves: if AniList or the server fail, it is just not there. */
    private fun loadPersonal() {
        personalJob?.cancel()
        personalJob = viewLifecycleOwner.lifecycleScope.launch {
            runCatching { container.recommendations.refreshHidden() }
            val result = runCatching { container.recommendations.personal(library) }.getOrNull()
            ensureActive()
            personal = result ?: RecommendationRepository.Personal()
            renderShelves()
        }
    }

    private fun loadGenreShelf(origin: String, genres: List<String>) {
        // Set before asking, so that rendering again does not repeat the request.
        genreShelf = GenreShelf(origin, genres, emptyList())
        viewLifecycleOwner.lifecycleScope.launch {
            val items = runCatching {
                container.aniListApi.fetchDiscoverBrowse(1, origin, genres, emptyList(), "ALL", "SCORE").items
            }.getOrNull().orEmpty()
            if (_binding == null || origin != selectedOrigin) return@launch
            genreShelf = GenreShelf(origin, genres, items)
            renderShelves()
        }
    }

    private fun isBrowsing(): Boolean =
        browseSort != null || selectedStatus != "ALL" || selectedGenres.isNotEmpty() || selectedTags.isNotEmpty()

    private fun reloadDiscover(resetBrowse: Boolean) {
        val useBrowseMode = isBrowsing()
        if (useBrowseMode) {
            binding.discoverShelvesContainer.visibility = View.GONE
            binding.rvDiscoverBrowse.visibility = View.VISIBLE
            if (resetBrowse) {
                browsePage = 1
                browseItems.clear()
                browseAdapter.submitList(emptyList())
            }
            loadBrowsePage(1, append = false)
        } else {
            binding.rvDiscoverBrowse.visibility = View.GONE
            binding.btnLoadMoreDiscover.visibility = View.GONE
            binding.discoverShelvesContainer.visibility = View.VISIBLE
            loadShelves()
        }
    }

    private fun loadShelves() {
        val origin = selectedOrigin
        binding.discoverProgress.visibility = View.VISIBLE
        binding.discoverError.visibility = View.GONE
        renderShelves()
        viewLifecycleOwner.lifecycleScope.launch {
            runCatching { container.aniListApi.fetchDiscoverHome(origin) }
                .onSuccess { data ->
                    if (_binding == null || origin != selectedOrigin) return@onSuccess
                    binding.discoverProgress.visibility = View.GONE
                    discover = data
                    renderShelves()
                }.onFailure { err ->
                    if (_binding == null || origin != selectedOrigin) return@onFailure
                    binding.discoverProgress.visibility = View.GONE
                    binding.discoverError.visibility = View.VISIBLE
                    binding.discoverError.text = "No se pudo cargar AniList: ${err.message}"
                }
        }
    }

    /** Draws whatever is loaded; called again as each part arrives. */
    private fun renderShelves() {
        if (_binding == null || isBrowsing()) return
        val parent = binding.discoverShelvesContainer
        val positions = HashMap<Any, Parcelable?>()
        parent.children.filterIsInstance<RecyclerView>().forEach { rv ->
            rv.tag?.let { positions[it] = rv.layoutManager?.onSaveInstanceState() }
        }
        parent.removeAllViews()

        val hidden = container.recommendations.hidden.value
        personal?.let { data ->
            val shelves = container.recommendations.shelves(data, library, hidden, selectedOrigin)
            if (shelves.forYou.size >= MIN_FOR_YOU) {
                addShelf(
                    parent,
                    getString(R.string.home_for_you),
                    shelves.forYou.map { it.media },
                    subtitles = shelves.forYou.associate { it.media.id to Recommender.reasonLabel(it.reasons) },
                )
            } else {
                addGenreShelf(parent)
            }
            shelves.because.forEach { addShelf(parent, getString(R.string.home_because, it.title), it.items) }
        }
        discover?.let { data ->
            fun visible(items: List<DiscoverMedia>) = items.filter { it.id !in hidden }
            addShelf(parent, getString(R.string.home_trending), visible(data.trending), "TRENDING")
            addShelf(parent, getString(R.string.home_new_releases), visible(data.newReleases), "NEW")
            addShelf(parent, getString(R.string.home_popular_releasing), visible(data.popularReleasing), "POPULAR")
            addShelf(parent, getString(R.string.home_top_rated), visible(data.topRated), "SCORE")
        }
        if (hidden.isNotEmpty()) addHiddenButton(parent, hidden.size)

        parent.children.filterIsInstance<RecyclerView>().forEach { rv ->
            positions[rv.tag]?.let { rv.layoutManager?.onRestoreInstanceState(it) }
        }
    }

    private fun addGenreShelf(parent: LinearLayout) {
        val shelf = genreShelf
        if (shelf == null || shelf.origin != selectedOrigin) {
            // AniList requires every genre given, so more than two leaves almost nothing.
            val genres = DiscoverGenres.top(library, 2)
            if (genres.isNotEmpty()) loadGenreShelf(selectedOrigin, genres)
            return
        }
        val index = LibraryIndex(library, System.currentTimeMillis() / 1000L)
        val hidden = container.recommendations.hidden.value
        addShelf(
            parent,
            getString(R.string.home_for_you_genres, shelf.genres.joinToString(" y ") { DiscoverGenres.label(it) }),
            shelf.items.filter { it !in index && it.id !in hidden },
        )
    }

    private fun addHiddenButton(parent: LinearLayout, count: Int) {
        val button = MaterialButton(requireContext(), null, com.google.android.material.R.attr.borderlessButtonStyle).apply {
            text = getString(R.string.home_hidden_count, count)
            textSize = 12f
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            )
            setOnClickListener { showHiddenDialog() }
        }
        parent.addView(button)
    }

    private fun showHiddenDialog() {
        val items = container.recommendations.hidden.value.entries.sortedBy { it.value }
        val restore = BooleanArray(items.size)
        MaterialAlertDialogBuilder(requireContext())
            .setTitle(R.string.home_hidden_restore)
            .setMultiChoiceItems(items.map { it.value }.toTypedArray(), restore) { _, which, checked ->
                restore[which] = checked
            }
            .setPositiveButton(R.string.home_hidden_restore_action) { _, _ ->
                items.filterIndexed { i, _ -> restore[i] }.forEach { (id, title) ->
                    HiddenMedia.set(requireContext(), id, title, hide = false)
                }
            }
            .setNegativeButton(R.string.action_cancel, null)
            .show()
    }

    private fun loadBrowsePage(page: Int, append: Boolean) {
        binding.discoverProgress.visibility = View.VISIBLE
        binding.discoverError.visibility = View.GONE
        viewLifecycleOwner.lifecycleScope.launch {
            runCatching {
                container.aniListApi.fetchDiscoverBrowse(
                    page = page,
                    origin = selectedOrigin,
                    genres = selectedGenres.toList(),
                    tags = selectedTags.toList(),
                    status = selectedStatus,
                    sort = browseSort ?: "TRENDING",
                )
            }.onSuccess { res ->
                if (_binding == null) return@onSuccess
                binding.discoverProgress.visibility = View.GONE
                if (!append) browseItems.clear()
                browseItems.addAll(res.items)
                browsePage = page
                browseHasNext = res.hasNextPage
                renderBrowse()
                binding.btnLoadMoreDiscover.visibility = if (browseHasNext) View.VISIBLE else View.GONE
            }.onFailure { err ->
                if (_binding == null) return@onFailure
                binding.discoverProgress.visibility = View.GONE
                binding.discoverError.visibility = View.VISIBLE
                binding.discoverError.text = err.message ?: "Error al cargar catálogo."
            }
        }
    }

    private fun renderBrowse() {
        if (_binding == null || !isBrowsing()) return
        val hidden = container.recommendations.hidden.value
        browseAdapter.submitList(browseItems.filter { it.id !in hidden }.map { it.toUiCard() })
    }

    private fun addShelf(
        parent: LinearLayout,
        title: String,
        items: List<DiscoverMedia>,
        sortKey: String? = null,
        subtitles: Map<Int, String> = emptyMap(),
    ) {
        if (items.isEmpty()) return
        val density = resources.displayMetrics.density

        val header = LinearLayout(requireContext()).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setPadding((12 * density).toInt(), (10 * density).toInt(), (8 * density).toInt(), (4 * density).toInt())
        }
        val titleView = TextView(requireContext()).apply {
            text = title
            textSize = 15f
            setTypeface(null, android.graphics.Typeface.BOLD)
            setTextColor(requireContext().getColor(R.color.text_primary))
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        header.addView(titleView)

        if (sortKey != null) {
            val seeAll = MaterialButton(requireContext(), null, com.google.android.material.R.attr.borderlessButtonStyle).apply {
                text = getString(R.string.home_see_all)
                textSize = 12f
                setOnClickListener {
                    browseSort = sortKey
                    reloadDiscover(resetBrowse = true)
                }
            }
            header.addView(seeAll)
        }
        parent.addView(header)

        val byId = items.associateBy { it.id.toString() }
        val rv = RecyclerView(requireContext()).apply {
            tag = title
            layoutManager = LinearLayoutManager(requireContext(), LinearLayoutManager.HORIZONTAL, false)
            clipToPadding = false
            setPadding((8 * density).toInt(), 0, (8 * density).toInt(), 0)
            adapter = MangaCardAdapter(fixedWidthDp = 122) { card ->
                val target = byId[card.key] ?: return@MangaCardAdapter
                openPreview(target)
            }.also { ad ->
                ad.submitList(items.map { it.toUiCard(subtitle = subtitles[it.id]) })
            }
        }
        parent.addView(rv)
    }

    private fun showFiltersDialog() {
        val statuses = arrayOf("Todos los estados", "En emisión", "Finalizado")
        val statusKeys = arrayOf("ALL", "RELEASING", "FINISHED")
        val checkedStatus = statusKeys.indexOf(selectedStatus).coerceAtLeast(0)

        MaterialAlertDialogBuilder(requireContext())
            .setTitle("Estado de publicación")
            .setSingleChoiceItems(statuses, checkedStatus) { dialog, which ->
                selectedStatus = statusKeys[which]
                dialog.dismiss()
                showGenrePickerDialog()
            }
            .setNeutralButton("Limpiar") { _, _ ->
                selectedStatus = "ALL"
                selectedGenres = emptySet()
                selectedTags = emptySet()
                browseSort = null
                reloadDiscover(resetBrowse = true)
            }
            .setNegativeButton(R.string.action_close, null)
            .show()
    }

    private fun showGenrePickerDialog() {
        val genres = DiscoverGenres.genres.entries.toList()
        val tags = DiscoverGenres.tags.entries.toList()
        val labels = (genres + tags).map { it.value }.toTypedArray()
        val checked = BooleanArray(labels.size) { i ->
            if (i < genres.size) genres[i].key in selectedGenres else tags[i - genres.size].key in selectedTags
        }
        MaterialAlertDialogBuilder(requireContext())
            .setTitle(R.string.home_genres_and_tags)
            .setMultiChoiceItems(labels, checked) { _, which, isChecked ->
                checked[which] = isChecked
            }
            .setPositiveButton("Aplicar") { _, _ ->
                selectedGenres = genres.filterIndexed { i, _ -> checked[i] }.map { it.key }.toSet()
                selectedTags = tags.filterIndexed { i, _ -> checked[genres.size + i] }.map { it.key }.toSet()
                reloadDiscover(resetBrowse = true)
            }
            .setNegativeButton(R.string.action_cancel, null)
            .show()
    }

    private fun openPreview(media: DiscoverMedia) {
        DiscoverPreviewSheet.show(
            fragmentManager = childFragmentManager,
            media = media,
            inLibrary = media in LibraryIndex(library, System.currentTimeMillis() / 1000L),
            onOpenSimilar = ::openPreview,
        )
    }

    private fun toUiCard(manga: MangaCard): UiMangaCard = UiMangaCard(
        key = manga.id.toString(),
        title = manga.title,
        coverUrl = container.suwayomiApi.resolveUrl(manga.thumbnailUrl),
        unreadBadge = if (manga.unreadCount > 0) manga.unreadCount.toString() else null,
    )

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }

    private companion object {
        /** With fewer, «Para ti» falls back to the genres of the library. */
        const val MIN_FOR_YOU = 4
    }
}
