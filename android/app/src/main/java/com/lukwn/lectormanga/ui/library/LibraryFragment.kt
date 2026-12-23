package com.lukwn.lectormanga.ui.library

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.RadioButton
import androidx.core.widget.doAfterTextChanged
import androidx.fragment.app.Fragment
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.data.covers.ownCoverId
import com.lukwn.lectormanga.data.db.LocalMangaSummary
import com.lukwn.lectormanga.data.library.batchSize
import com.lukwn.lectormanga.data.library.isGathering
import com.lukwn.lectormanga.data.network.Category
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.storage.CoverStore
import com.lukwn.lectormanga.databinding.FragmentLibraryBinding
import com.lukwn.lectormanga.databinding.ItemLibraryHeaderBinding
import com.lukwn.lectormanga.ui.common.Dialogs
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.common.kept
import com.lukwn.lectormanga.ui.common.setUpCoverGrid
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class LibraryFragment : Fragment() {

    private var _binding: FragmentLibraryBinding? = null
    private val binding get() = _binding!!
    private var _header: ItemLibraryHeaderBinding? = null
    private val header get() = _header!!
    private val container get() = (requireActivity().application as LectorMangaApp).container

    private lateinit var adapter: MangaCardAdapter
    private val model by lazy { ViewModelProvider(this)[LibraryModel::class.java] }
    private var allMangas by kept(::model, LibraryModel::mangas)
    private var localSummaries by kept(::model, LibraryModel::localSummaries)
    private var localCountsByMangaId by kept(::model, LibraryModel::localCounts)
    private var localCoversByMangaId by kept(::model, LibraryModel::localCovers)
    private var categories by kept(::model, LibraryModel::categories)
    private var selectedCategoryId by kept(::model, LibraryModel::selectedCategoryId)
    private var searchQuery by kept(::model, LibraryModel::searchQuery)
    private var offlineFallbackActive by kept(::model, LibraryModel::offlineFallback)
    /** Changes of own covers already on screen. */
    private var seenCovers = 0
    /** Changes of «Juntar capítulos» already on screen. */
    private var seenBatches = 0

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = FragmentLibraryBinding.inflate(inflater, container, false)
        // Its row takes the size from the list, which needs to have a layout.
        binding.recycler.layoutManager = LinearLayoutManager(requireContext())
        _header = ItemLibraryHeaderBinding.inflate(inflater, binding.recycler, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        adapter = MangaCardAdapter { card ->
            val id = card.key.toIntOrNull() ?: return@MangaCardAdapter
            startActivity(MangaDetailActivity.createIntent(requireContext(), id, card.title, card.coverUrl))
        }
        binding.recycler.setUpCoverGrid(adapter, header.root)

        header.chipUnread.isChecked = container.prefs.libraryUnreadOnly
        header.chipDownloaded.isChecked = container.prefs.libraryDownloadedOnly

        header.chipUnread.setOnCheckedChangeListener { _, checked ->
            container.prefs.libraryUnreadOnly = checked
            applyFilters()
        }
        header.chipDownloaded.setOnCheckedChangeListener { _, checked ->
            container.prefs.libraryDownloadedOnly = checked
            applyFilters()
        }
        // The header is not on screen when view state is restored.
        header.searchInput.setText(searchQuery)
        header.searchInput.doAfterTextChanged { text ->
            searchQuery = text?.toString().orEmpty()
            applyFilters()
        }
        header.btnSort.setOnClickListener { showSortDialog() }
        header.btnRefreshLibrary.setOnClickListener { triggerLibraryUpdate() }
        header.btnStopUpdate.setOnClickListener {
            viewLifecycleOwner.lifecycleScope.launch {
                runCatching { container.suwayomiApi.stopLibraryUpdate() }
                header.updateBanner.visibility = View.GONE
            }
        }
        binding.swipeRefresh.setOnRefreshListener { loadLibrary() }

        header.categoryTabs.onChecked = { id ->
            selectedCategoryId = header.categoryTabs.findViewById<View>(id).tag as Int
            applyFilters()
        }

        // After a rotation: the same rows at once, so the list finds its place.
        if (offlineFallbackActive) {
            showOfflineFallback()
        } else if (allMangas.isNotEmpty()) {
            buildCategoryTabs()
            applyFilters()
        }
        loadLibrary()
    }

    override fun onResume() {
        super.onResume()
        val changed = seenCovers != container.ownCovers.changes.value || seenBatches != container.batches.changes.value
        if (_binding != null && (allMangas.isEmpty() || changed)) loadLibrary()
    }

    private fun loadLibrary() {
        seenCovers = container.ownCovers.changes.value
        seenBatches = container.batches.changes.value
        viewLifecycleOwner.lifecycleScope.launch {
            localSummaries = container.db.localLibraryDao().getDownloadedSummaries()
            localCountsByMangaId = localSummaries.associate { it.id to it.chapterCount }
            localCoversByMangaId = localSummaries.mapNotNull { s -> s.coverLocalPath?.let { s.id to it } }.toMap()

            if (container.prefs.offlineMode) {
                showOfflineFallback()
                binding.swipeRefresh.isRefreshing = false
                return@launch
            }

            try {
                val cats = container.suwayomiApi.categories()
                val mangas = container.suwayomiApi.libraryMangas()
                if (_binding == null) return@launch
                offlineFallbackActive = false
                allMangas = mangas
                // Hide empty default category (id 0) unless it is the only one.
                categories = cats.filter { cat ->
                    if (cat.id != 0) true
                    else cats.size == 1 || mangas.any { m -> m.categories.nodes.isEmpty() || m.categories.nodes.any { it.id == 0 } }
                }
                buildCategoryTabs()
                applyFilters()
                val covers = container.covers
                container.appScope.launch { covers.sync(mangas) }
            } catch (e: CancellationException) {
                // Turned while loading: that is not being offline.
                throw e
            } catch (_: Throwable) {
                if (_binding == null) return@launch
                showOfflineFallback()
            } finally {
                if (_binding != null) binding.swipeRefresh.isRefreshing = false
            }
        }
    }

    private fun showOfflineFallback() {
        offlineFallbackActive = true
        header.categoryScroll.visibility = View.GONE
        val q = FormatUtils.normalizeForSearch(searchQuery)
        val filtered = localSummaries.filter { q.isEmpty() || FormatUtils.normalizeForSearch(it.title).contains(q) }
        header.emptyText.visibility = if (filtered.isEmpty()) View.VISIBLE else View.GONE
        header.emptyText.text = if (filtered.isEmpty()) "No hay mangas descargados en este dispositivo" else ""
        adapter.submitList(
            filtered.map {
                UiMangaCard(
                    key = it.id.toString(),
                    title = it.title,
                    coverFilePath = it.coverLocalPath,
                    coverUrl = container.suwayomiApi.resolveUrl(it.thumbnailUrl),
                    unreadBadge = if (it.unreadCount > 0) it.unreadCount.toString() else null,
                    secondaryBadge = "${it.chapterCount} local",
                )
            },
        )
    }

    private fun buildCategoryTabs() {
        header.categoryScroll.visibility = if (categories.size > 1) View.VISIBLE else View.GONE
        // It may have been deleted since the last time.
        val target = categories.find { it.id == selectedCategoryId } ?: categories.firstOrNull()
        selectedCategoryId = target?.id
        header.categoryTabs.removeAllViews()
        for (category in categories) {
            val tab = layoutInflater.inflate(R.layout.item_category_tab, header.categoryTabs, false) as RadioButton
            tab.id = View.generateViewId()
            tab.tag = category.id
            tab.text = category.name
            header.categoryTabs.addView(tab)
            if (category == target) header.categoryTabs.check(tab.id)
        }
    }

    private fun applyFilters() {
        if (offlineFallbackActive) {
            loadLibrary()
            return
        }
        val unreadOnly = container.prefs.libraryUnreadOnly
        val downloadedOnly = container.prefs.libraryDownloadedOnly
        val sort = container.prefs.librarySort
        val asc = container.prefs.librarySortAsc
        val q = FormatUtils.normalizeForSearch(searchQuery)

        var list = allMangas.filter { manga ->
            val inCat = selectedCategoryId == null ||
                (selectedCategoryId == 0 && (manga.categories.nodes.isEmpty() || manga.categories.nodes.any { it.id == 0 })) ||
                manga.categories.nodes.any { it.id == selectedCategoryId }
            val matchesQ = q.isEmpty() || FormatUtils.normalizeForSearch(manga.title).contains(q)
            val matchesUnread = !unreadOnly || manga.unreadCount > 0
            val matchesLocal = !downloadedOnly || (localCountsByMangaId[manga.id] ?: 0) > 0
            inCat && matchesQ && matchesUnread && matchesLocal
        }

        val comparator: Comparator<MangaCard> = when (sort) {
            "TITLE" -> compareBy { FormatUtils.normalizeForSearch(it.title) }
            "UNREAD" -> compareBy { it.unreadCount }
            "ADDED" -> compareBy { it.inLibraryAt?.toLongOrNull() ?: 0L }
            "LATEST_CHAPTER" -> compareBy { it.latestUploadedChapter?.uploadDate?.toLongOrNull() ?: 0L }
            else -> compareBy { it.lastReadAt() }
        }
        list = if (asc) list.sortedWith(comparator) else list.sortedWith(comparator.reversed())

        header.emptyText.visibility = if (list.isEmpty()) View.VISIBLE else View.GONE
        header.emptyText.text = getString(R.string.library_empty)
        adapter.submitList(
            list.map { m ->
                val localCount = localCountsByMangaId[m.id] ?: 0
                val batch = if (isGathering(m)) batchSize(m.meta) else 0
                UiMangaCard(
                    key = m.id.toString(),
                    title = m.title,
                    // Until the saved file is the cover in use, the server's.
                    coverFilePath = localCoversByMangaId[m.id]?.takeIf { CoverStore.isCurrent(it, ownCoverId(m.meta)) },
                    coverUrl = container.suwayomiApi.resolveUrl(m.cover),
                    unreadBadge = when {
                        batch > 0 -> "${m.unreadCount}/$batch"
                        m.unreadCount > 0 -> m.unreadCount.toString()
                        else -> null
                    },
                    unreadDescription = if (batch > 0) "${m.unreadCount} de $batch capítulos juntados" else null,
                    secondaryBadge = if (localCount > 0) "$localCount CBZ" else null,
                )
            },
        )
    }

    private fun showSortDialog() {
        val labels = arrayOf("Última lectura", "Título", "Sin leer", "Último capítulo", "Fecha de añadido")
        val keys = arrayOf("LAST_READ", "TITLE", "UNREAD", "LATEST_CHAPTER", "ADDED")
        val checked = keys.indexOf(container.prefs.librarySort).coerceAtLeast(0)
        Dialogs.builder(requireContext())
            .setTitle("Ordenar por")
            .setSingleChoiceItems(labels, checked) { dialog, which ->
                val key = keys[which]
                if (container.prefs.librarySort == key) {
                    container.prefs.librarySortAsc = !container.prefs.librarySortAsc
                } else {
                    container.prefs.librarySort = key
                    container.prefs.librarySortAsc = key == "TITLE"
                }
                dialog.dismiss()
                applyFilters()
            }
            .setNegativeButton(R.string.action_close, null)
            .show()
    }

    private fun triggerLibraryUpdate() {
        viewLifecycleOwner.lifecycleScope.launch {
            runCatching { container.suwayomiApi.updateLibrary() }.onSuccess {
                header.updateBanner.visibility = View.VISIBLE
                while (_binding != null) {
                    delay(2000)
                    val info = runCatching { container.suwayomiApi.libraryUpdateStatus() }.getOrNull() ?: break
                    if (!info.isRunning) {
                        header.updateBanner.visibility = View.GONE
                        loadLibrary()
                        break
                    }
                    header.updateBannerText.text =
                        "Actualizando (${info.finishedJobs}/${info.totalJobs})…"
                }
            }
        }
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
        _header = null
    }
}

/** What the library has shown and how it was filtered, kept across a rotation. */
internal class LibraryModel : ViewModel() {
    var mangas: List<MangaCard> = emptyList()
    var localSummaries: List<LocalMangaSummary> = emptyList()
    var localCounts: Map<Int, Int> = emptyMap()
    var localCovers: Map<Int, String> = emptyMap()
    var categories: List<Category> = emptyList()
    var selectedCategoryId: Int? = null
    var searchQuery = ""
    var offlineFallback = false
}
