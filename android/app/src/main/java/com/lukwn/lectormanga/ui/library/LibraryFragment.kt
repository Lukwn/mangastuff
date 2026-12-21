package com.lukwn.lectormanga.ui.library

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.core.widget.doAfterTextChanged
import androidx.fragment.app.Fragment
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.GridLayoutManager
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.tabs.TabLayout
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.network.Category
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.databinding.FragmentLibraryBinding
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class LibraryFragment : Fragment() {

    private var _binding: FragmentLibraryBinding? = null
    private val binding get() = _binding!!
    private val container get() = (requireActivity().application as LectorMangaApp).container

    private lateinit var adapter: MangaCardAdapter
    private var allMangas: List<MangaCard> = emptyList()
    private var localCountsByMangaId: Map<Int, Int> = emptyMap()
    private var localCoversByMangaId: Map<Int, String> = emptyMap()
    private var categories: List<Category> = emptyList()
    private var selectedCategoryId: Int? = null
    private var searchQuery: String = ""
    private var offlineFallbackActive: Boolean = false

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = FragmentLibraryBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val cols = when {
            resources.configuration.screenWidthDp >= 900 -> 6
            resources.configuration.screenWidthDp >= 600 -> 4
            else -> 3
        }
        adapter = MangaCardAdapter { card ->
            val id = card.key.toIntOrNull() ?: return@MangaCardAdapter
            startActivity(MangaDetailActivity.createIntent(requireContext(), id, card.title, card.coverUrl))
        }
        binding.recycler.layoutManager = GridLayoutManager(requireContext(), cols)
        binding.recycler.adapter = adapter

        binding.chipUnread.isChecked = container.prefs.libraryUnreadOnly
        binding.chipDownloaded.isChecked = container.prefs.libraryDownloadedOnly

        binding.chipUnread.setOnCheckedChangeListener { _, checked ->
            container.prefs.libraryUnreadOnly = checked
            applyFilters()
        }
        binding.chipDownloaded.setOnCheckedChangeListener { _, checked ->
            container.prefs.libraryDownloadedOnly = checked
            applyFilters()
        }
        binding.searchInput.doAfterTextChanged { text ->
            searchQuery = text?.toString().orEmpty()
            applyFilters()
        }
        binding.btnSort.setOnClickListener { showSortDialog() }
        binding.btnRefreshLibrary.setOnClickListener { triggerLibraryUpdate() }
        binding.btnStopUpdate.setOnClickListener {
            viewLifecycleOwner.lifecycleScope.launch {
                runCatching { container.suwayomiApi.stopLibraryUpdate() }
                binding.updateBanner.visibility = View.GONE
            }
        }
        binding.swipeRefresh.setOnRefreshListener { loadLibrary() }

        binding.categoryTabs.addOnTabSelectedListener(object : TabLayout.OnTabSelectedListener {
            override fun onTabSelected(tab: TabLayout.Tab?) {
                selectedCategoryId = tab?.tag as? Int
                applyFilters()
            }
            override fun onTabUnselected(tab: TabLayout.Tab?) {}
            override fun onTabReselected(tab: TabLayout.Tab?) {}
        })

        loadLibrary()
    }

    override fun onResume() {
        super.onResume()
        if (_binding != null && allMangas.isEmpty()) loadLibrary()
    }

    private fun loadLibrary() {
        viewLifecycleOwner.lifecycleScope.launch {
            val localSummaries = container.db.localLibraryDao().getDownloadedSummaries()
            localCountsByMangaId = localSummaries.associate { it.id to it.chapterCount }
            localCoversByMangaId = localSummaries.mapNotNull { s -> s.coverLocalPath?.let { s.id to it } }.toMap()

            if (container.prefs.offlineMode) {
                showOfflineFallback(localSummaries)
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
            } catch (_: Throwable) {
                if (_binding == null) return@launch
                showOfflineFallback(localSummaries)
            } finally {
                if (_binding != null) binding.swipeRefresh.isRefreshing = false
            }
        }
    }

    private fun showOfflineFallback(localSummaries: List<com.lukwn.lectormanga.data.db.LocalMangaSummary>) {
        offlineFallbackActive = true
        binding.categoryTabs.visibility = View.GONE
        val q = FormatUtils.normalizeForSearch(searchQuery)
        val filtered = localSummaries.filter { q.isEmpty() || FormatUtils.normalizeForSearch(it.title).contains(q) }
        binding.emptyText.visibility = if (filtered.isEmpty()) View.VISIBLE else View.GONE
        binding.emptyText.text = if (filtered.isEmpty()) "No hay mangas descargados en este dispositivo" else ""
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
        binding.categoryTabs.visibility = if (categories.size > 1) View.VISIBLE else View.GONE
        binding.categoryTabs.removeAllTabs()
        val targetCat = selectedCategoryId ?: categories.firstOrNull()?.id
        categories.forEach { cat ->
            val tab = binding.categoryTabs.newTab().setText(cat.name).setTag(cat.id)
            binding.categoryTabs.addTab(tab, cat.id == targetCat)
        }
        selectedCategoryId = targetCat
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
            else -> compareBy { it.latestReadChapter?.lastReadAt?.toLongOrNull() ?: 0L }
        }
        list = if (asc) list.sortedWith(comparator) else list.sortedWith(comparator.reversed())

        binding.emptyText.visibility = if (list.isEmpty()) View.VISIBLE else View.GONE
        binding.emptyText.text = getString(R.string.library_empty)
        adapter.submitList(
            list.map { m ->
                val localCount = localCountsByMangaId[m.id] ?: 0
                UiMangaCard(
                    key = m.id.toString(),
                    title = m.title,
                    coverFilePath = localCoversByMangaId[m.id],
                    coverUrl = container.suwayomiApi.resolveUrl(m.thumbnailUrl),
                    unreadBadge = if (m.unreadCount > 0) m.unreadCount.toString() else null,
                    secondaryBadge = if (localCount > 0) "$localCount CBZ" else null,
                )
            },
        )
    }

    private fun showSortDialog() {
        val labels = arrayOf("Última lectura", "Título", "Sin leer", "Último capítulo", "Fecha de añadido")
        val keys = arrayOf("LAST_READ", "TITLE", "UNREAD", "LATEST_CHAPTER", "ADDED")
        val checked = keys.indexOf(container.prefs.librarySort).coerceAtLeast(0)
        MaterialAlertDialogBuilder(requireContext())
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
                binding.updateBanner.visibility = View.VISIBLE
                while (_binding != null) {
                    delay(2000)
                    val info = runCatching { container.suwayomiApi.libraryUpdateStatus() }.getOrNull() ?: break
                    if (!info.isRunning) {
                        binding.updateBanner.visibility = View.GONE
                        loadLibrary()
                        break
                    }
                    binding.updateBannerText.text =
                        "Actualizando (${info.finishedJobs}/${info.totalJobs})…"
                }
            }
        }
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }
}
