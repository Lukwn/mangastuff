package com.lukwn.lectormanga.ui.browse

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.view.inputmethod.EditorInfo
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.ArrayAdapter
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.network.FilterChange
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.SourceFilter
import com.lukwn.lectormanga.databinding.ActivitySourceCatalogBinding
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import kotlinx.coroutines.launch

class SourceCatalogActivity : AppCompatActivity() {

    private lateinit var binding: ActivitySourceCatalogBinding
    private val container get() = (application as LectorMangaApp).container

    private lateinit var sourceId: String
    private var mode: String = "POPULAR"
    private var query: String = ""
    private var page: Int = 1
    private var hasNextPage: Boolean = false
    private var isLoading: Boolean = false
    private val items = ArrayList<MangaCard>()
    private val seenIds = HashSet<Int>()
    private var activeFilters: List<FilterChange> = emptyList()
    private lateinit var adapter: MangaCardAdapter

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivitySourceCatalogBinding.inflate(layoutInflater)
        setContentView(binding.root)
        WindowInsetsHelper.applyEdgeToEdge(
            activity = this,
            root = binding.root,
            topView = binding.topBar,
        )

        sourceId = intent.getStringExtra(EXTRA_SOURCE_ID).orEmpty()
        binding.title.text = intent.getStringExtra(EXTRA_SOURCE_NAME).orEmpty()
        val supportsLatest = intent.getBooleanExtra(EXTRA_SUPPORTS_LATEST, false)
        binding.chipLatest.visibility = if (supportsLatest) View.VISIBLE else View.GONE

        binding.btnBack.setOnClickListener { finish() }
        binding.btnFilters.setOnClickListener { openFiltersDialog() }

        val cols = when {
            resources.configuration.screenWidthDp >= 900 -> 6
            resources.configuration.screenWidthDp >= 600 -> 4
            else -> 3
        }
        val lm = GridLayoutManager(this, cols)
        adapter = MangaCardAdapter { card ->
            val id = card.key.toIntOrNull() ?: return@MangaCardAdapter
            startActivity(MangaDetailActivity.createIntent(this, id, card.title, card.coverUrl))
        }
        binding.recycler.layoutManager = lm
        binding.recycler.adapter = adapter

        binding.recycler.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrolled(rv: RecyclerView, dx: Int, dy: Int) {
                if (!isLoading && hasNextPage && lm.findLastVisibleItemPosition() >= items.size - 6) {
                    loadPage(page + 1, append = true)
                }
            }
        })

        binding.modeChips.setOnCheckedStateChangeListener { _, checkedIds ->
            val next = if (checkedIds.firstOrNull() == R.id.chip_latest) "LATEST" else "POPULAR"
            if (mode != next || query.isNotBlank()) {
                mode = next
                query = ""
                binding.searchInput.setText("")
                loadPage(1, append = false)
            }
        }

        val submitSearch = {
            query = binding.searchInput.text?.toString()?.trim().orEmpty()
            mode = if (query.isNotEmpty() || activeFilters.isNotEmpty()) "SEARCH" else "POPULAR"
            loadPage(1, append = false)
        }
        binding.btnSearch.setOnClickListener { submitSearch() }
        binding.searchInput.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_SEARCH) {
                submitSearch()
                true
            } else {
                false
            }
        }

        loadPage(1, append = false)
    }

    private fun loadPage(targetPage: Int, append: Boolean) {
        if (isLoading) return
        isLoading = true
        if (!append) {
            binding.progress.visibility = View.VISIBLE
            binding.emptyText.visibility = View.GONE
            items.clear()
            seenIds.clear()
            adapter.submitList(emptyList())
        }
        lifecycleScope.launch {
            runCatching {
                container.suwayomiApi.fetchSourceManga(
                    sourceId = sourceId,
                    type = mode,
                    page = targetPage,
                    query = query.takeIf { it.isNotBlank() },
                    filters = if (mode == "SEARCH") activeFilters else emptyList(),
                )
            }.onSuccess { res ->
                page = targetPage
                hasNextPage = res.hasNextPage
                res.mangas.forEach { m ->
                    if (seenIds.add(m.id)) items.add(m)
                }
                adapter.submitList(
                    items.map {
                        UiMangaCard(
                            key = it.id.toString(),
                            title = it.title,
                            coverUrl = container.suwayomiApi.resolveUrl(it.thumbnailUrl),
                            secondaryBadge = if (it.inLibrary) "En bibl." else null,
                        )
                    },
                )
                if (items.isEmpty()) {
                    binding.emptyText.visibility = View.VISIBLE
                    binding.emptyText.text = "Sin resultados"
                }
            }.onFailure { err ->
                if (items.isEmpty()) {
                    binding.emptyText.visibility = View.VISIBLE
                    binding.emptyText.text = err.message ?: "Error al cargar la fuente."
                }
            }
            binding.progress.visibility = View.GONE
            isLoading = false
        }
    }

    private fun openFiltersDialog() {
        lifecycleScope.launch {
            val filters = runCatching { container.suwayomiApi.sourceFilters(sourceId) }.getOrNull().orEmpty()
            if (filters.isEmpty()) {
                MaterialAlertDialogBuilder(this@SourceCatalogActivity)
                    .setTitle(R.string.catalog_filters)
                    .setMessage("Esta fuente no ofrece filtros adicionales.")
                    .setPositiveButton(R.string.action_ok, null)
                    .show()
                return@launch
            }

            val box = LinearLayout(this@SourceCatalogActivity).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(48, 24, 48, 24)
            }
            val collectors = ArrayList<() -> FilterChange?>()
            filters.forEachIndexed { idx, filter ->
                addFilterControl(box, filter, idx, collectors)
            }
            val scroll = ScrollView(this@SourceCatalogActivity).apply { addView(box) }

            MaterialAlertDialogBuilder(this@SourceCatalogActivity)
                .setTitle(R.string.catalog_filters)
                .setView(scroll)
                .setPositiveButton("Aplicar") { _, _ ->
                    activeFilters = collectors.mapNotNull { it() }
                    mode = "SEARCH"
                    loadPage(1, append = false)
                }
                .setNeutralButton("Limpiar") { _, _ ->
                    activeFilters = emptyList()
                    mode = if (query.isNotBlank()) "SEARCH" else "POPULAR"
                    loadPage(1, append = false)
                }
                .setNegativeButton(R.string.action_cancel, null)
                .show()
        }
    }

    private fun addFilterControl(
        box: LinearLayout,
        filter: SourceFilter,
        position: Int,
        collectors: MutableList<() -> FilterChange?>,
    ) {
        when (filter.__typename) {
            "CheckBoxFilter" -> {
                val cb = CheckBox(this).apply {
                    text = filter.name
                    isChecked = filter.defaultBool == true
                }
                box.addView(cb)
                collectors.add {
                    if (cb.isChecked != (filter.defaultBool == true)) FilterChange(position, checkBoxState = cb.isChecked) else null
                }
            }
            "SelectFilter" -> {
                val label = TextView(this).apply {
                    text = filter.name
                    setPadding(0, 16, 0, 4)
                }
                val spinner = Spinner(this).apply {
                    adapter = ArrayAdapter(this@SourceCatalogActivity, android.R.layout.simple_spinner_dropdown_item, filter.values)
                    setSelection(filter.defaultSelect ?: 0)
                }
                box.addView(label)
                box.addView(spinner)
                collectors.add {
                    if (spinner.selectedItemPosition != (filter.defaultSelect ?: 0)) {
                        FilterChange(position, selectState = spinner.selectedItemPosition)
                    } else null
                }
            }
            "TextFilter" -> {
                val edit = EditText(this).apply {
                    hint = filter.name
                    setText(filter.defaultText.orEmpty())
                }
                box.addView(edit)
                collectors.add {
                    val v = edit.text?.toString().orEmpty()
                    if (v != filter.defaultText.orEmpty()) FilterChange(position, textState = v) else null
                }
            }
            "HeaderFilter" -> {
                val tv = TextView(this).apply {
                    text = filter.name
                    setTypeface(null, android.graphics.Typeface.BOLD)
                    setPadding(0, 20, 0, 6)
                }
                box.addView(tv)
            }
            "GroupFilter" -> {
                val tv = TextView(this).apply {
                    text = filter.name
                    setTypeface(null, android.graphics.Typeface.BOLD)
                    setPadding(0, 20, 0, 4)
                }
                box.addView(tv)
                filter.filters.forEachIndexed { childIdx, child ->
                    if (child.__typename == "CheckBoxFilter") {
                        val cb = CheckBox(this).apply {
                            text = child.name
                            isChecked = child.defaultBool == true
                        }
                        box.addView(cb)
                        collectors.add {
                            if (cb.isChecked != (child.defaultBool == true)) {
                                FilterChange(position, groupChange = FilterChange(childIdx, checkBoxState = cb.isChecked))
                            } else null
                        }
                    }
                }
            }
        }
    }

    companion object {
        private const val EXTRA_SOURCE_ID = "source_id"
        private const val EXTRA_SOURCE_NAME = "source_name"
        private const val EXTRA_SUPPORTS_LATEST = "supports_latest"

        fun createIntent(context: Context, sourceId: String, name: String, supportsLatest: Boolean): Intent =
            Intent(context, SourceCatalogActivity::class.java).apply {
                putExtra(EXTRA_SOURCE_ID, sourceId)
                putExtra(EXTRA_SOURCE_NAME, name)
                putExtra(EXTRA_SUPPORTS_LATEST, supportsLatest)
            }
    }
}
