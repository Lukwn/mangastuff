package com.lukwn.lectormanga.ui.home

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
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
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.databinding.FragmentHomeBinding
import com.lukwn.lectormanga.ui.browse.GlobalSearchActivity
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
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
    private var topLibraryGenres: List<String> = emptyList()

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
                reloadDiscover(resetBrowse = true)
            }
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

        loadAll()
    }

    private fun loadAll() {
        binding.swipeRefresh.isRefreshing = false
        val isOffline = container.prefs.offlineMode
        binding.offlineBanner.visibility = if (isOffline) View.VISIBLE else View.GONE

        if (!isOffline) {
            loadContinueReading()
        } else {
            binding.sectionContinue.visibility = View.GONE
        }
        reloadDiscover(resetBrowse = true)
    }

    private fun loadContinueReading() {
        viewLifecycleOwner.lifecycleScope.launch {
            runCatching { container.suwayomiApi.libraryMangas() }
                .onSuccess { mangas ->
                    if (_binding == null) return@onSuccess
                    binding.offlineBanner.visibility = View.GONE
                    val genreCounts = HashMap<String, Int>()
                    mangas.forEach { m -> m.genre.forEach { g -> genreCounts[g] = (genreCounts[g] ?: 0) + 1 } }
                    topLibraryGenres = genreCounts.entries.sortedByDescending { it.value }.take(3).map { it.key }

                    val recent = mangas
                        .filter { it.latestReadChapter?.lastReadAt != null && it.unreadCount > 0 }
                        .sortedByDescending { it.latestReadChapter?.lastReadAt?.toLongOrNull() ?: 0L }
                        .take(16)
                    if (recent.isEmpty()) {
                        binding.sectionContinue.visibility = View.GONE
                    } else {
                        binding.sectionContinue.visibility = View.VISIBLE
                        continueAdapter.submitList(recent.map { toUiCard(it) })
                    }
                }
                .onFailure {
                    if (_binding != null) {
                        binding.offlineBanner.visibility = View.VISIBLE
                        binding.sectionContinue.visibility = View.GONE
                    }
                }
        }
    }

    private fun reloadDiscover(resetBrowse: Boolean) {
        val useBrowseMode = browseSort != null || selectedStatus != "ALL" || selectedGenres.isNotEmpty()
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
        binding.discoverProgress.visibility = View.VISIBLE
        binding.discoverError.visibility = View.GONE
        viewLifecycleOwner.lifecycleScope.launch {
            runCatching {
                container.aniListApi.fetchDiscoverHome(selectedOrigin, topLibraryGenres)
            }.onSuccess { data ->
                if (_binding == null) return@onSuccess
                binding.discoverProgress.visibility = View.GONE
                val shelves = binding.discoverShelvesContainer
                shelves.removeAllViews()
                addShelf(shelves, getString(R.string.home_trending), data.trending, "TRENDING")
                addShelf(shelves, getString(R.string.home_new_releases), data.newReleases, "NEW")
                if (data.recommended.isNotEmpty()) {
                    addShelf(shelves, getString(R.string.home_for_you), data.recommended, null)
                }
                addShelf(shelves, getString(R.string.home_popular_releasing), data.popularReleasing, "POPULAR")
                addShelf(shelves, getString(R.string.home_top_rated), data.topRated, "SCORE")
            }.onFailure { err ->
                if (_binding == null) return@onFailure
                binding.discoverProgress.visibility = View.GONE
                binding.discoverError.visibility = View.VISIBLE
                binding.discoverError.text = "No se pudo cargar AniList: ${err.message}"
            }
        }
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
                browseAdapter.submitList(
                    browseItems.map {
                        UiMangaCard(
                            key = it.id.toString(),
                            title = it.displayTitle(),
                            coverUrl = it.bestCover(),
                            secondaryBadge = it.averageScore?.let { s -> "$s%" },
                        )
                    },
                )
                binding.btnLoadMoreDiscover.visibility = if (browseHasNext) View.VISIBLE else View.GONE
            }.onFailure { err ->
                if (_binding == null) return@onFailure
                binding.discoverProgress.visibility = View.GONE
                binding.discoverError.visibility = View.VISIBLE
                binding.discoverError.text = err.message ?: "Error al cargar catálogo."
            }
        }
    }

    private fun addShelf(parent: LinearLayout, title: String, items: List<DiscoverMedia>, sortKey: String?) {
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
            layoutManager = LinearLayoutManager(requireContext(), LinearLayoutManager.HORIZONTAL, false)
            clipToPadding = false
            setPadding((8 * density).toInt(), 0, (8 * density).toInt(), 0)
            adapter = MangaCardAdapter(fixedWidthDp = 122) { card ->
                val target = byId[card.key] ?: return@MangaCardAdapter
                openPreview(target)
            }.also { ad ->
                ad.submitList(
                    items.map {
                        UiMangaCard(
                            key = it.id.toString(),
                            title = it.displayTitle(),
                            coverUrl = it.bestCover(),
                            secondaryBadge = it.averageScore?.let { s -> "$s%" },
                        )
                    },
                )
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
                browseSort = null
                reloadDiscover(resetBrowse = true)
            }
            .setNegativeButton(R.string.action_close, null)
            .show()
    }

    private fun showGenrePickerDialog() {
        val genres = arrayOf(
            "Action", "Adventure", "Comedy", "Drama", "Fantasy", "Horror",
            "Mystery", "Psychological", "Romance", "Sci-Fi", "Slice of Life",
            "Sports", "Supernatural", "Thriller",
        )
        val checked = BooleanArray(genres.size) { genres[it] in selectedGenres }
        MaterialAlertDialogBuilder(requireContext())
            .setTitle("Géneros")
            .setMultiChoiceItems(genres, checked) { _, which, isChecked ->
                checked[which] = isChecked
            }
            .setPositiveButton("Aplicar") { _, _ ->
                selectedGenres = genres.filterIndexed { idx, _ -> checked[idx] }.toSet()
                reloadDiscover(resetBrowse = true)
            }
            .setNegativeButton(R.string.action_cancel, null)
            .show()
    }

    private fun openPreview(media: DiscoverMedia) {
        DiscoverPreviewSheet(media) { similar -> openPreview(similar) }
            .show(childFragmentManager, "discover_preview")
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
}
