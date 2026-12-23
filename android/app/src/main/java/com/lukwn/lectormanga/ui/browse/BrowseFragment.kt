package com.lukwn.lectormanga.ui.browse

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.core.widget.doAfterTextChanged
import androidx.fragment.app.Fragment
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.ConcatAdapter
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import coil.load
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.network.SourceItem
import com.lukwn.lectormanga.databinding.FragmentBrowseBinding
import com.lukwn.lectormanga.databinding.ItemBrowseHeaderBinding
import com.lukwn.lectormanga.databinding.ItemSourceRowBinding
import com.lukwn.lectormanga.ui.common.Dialogs
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.kept
import com.lukwn.lectormanga.ui.common.obi
import com.lukwn.lectormanga.ui.common.readable
import com.lukwn.lectormanga.ui.widget.ViewAdapter
import kotlinx.coroutines.launch

class BrowseFragment : Fragment() {

    private var _binding: FragmentBrowseBinding? = null
    private val binding get() = _binding!!
    private var _header: ItemBrowseHeaderBinding? = null
    private val header get() = _header!!
    private val container get() = (requireActivity().application as LectorMangaApp).container

    private val model by lazy { ViewModelProvider(this)[BrowseModel::class.java] }
    private var allSources by kept(::model, BrowseModel::sources)
    private var query by kept(::model, BrowseModel::query)
    private lateinit var adapter: SourcesAdapter

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = FragmentBrowseBinding.inflate(inflater, container, false)
        // Its row takes the size from the list, which needs to have a layout.
        binding.recycler.layoutManager = LinearLayoutManager(requireContext())
        _header = ItemBrowseHeaderBinding.inflate(inflater, binding.recycler, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        adapter = SourcesAdapter(
            isPinned = { id -> id in container.prefs.pinnedSourceIds },
            resolveIcon = { url -> container.suwayomiApi.resolveUrl(url) },
            onTogglePin = { src ->
                val cur = container.prefs.pinnedSourceIds.toMutableSet()
                if (!cur.add(src.id)) cur.remove(src.id)
                container.prefs.pinnedSourceIds = cur
                applyFilters()
            },
            onClick = { src ->
                startActivity(SourceCatalogActivity.createIntent(requireContext(), src.id, src.displayName, src.supportsLatest))
            },
        )
        binding.recycler.itemAnimator = null
        binding.recycler.adapter = ConcatAdapter(ViewAdapter(header.root), adapter)

        // The header is not on screen when view state is restored.
        header.searchSources.setText(query)
        header.searchSources.doAfterTextChanged {
            query = it?.toString().orEmpty()
            applyFilters()
        }
        header.btnGlobalSearch.setOnClickListener {
            startActivity(GlobalSearchActivity.createIntent(requireContext(), ""))
        }
        header.btnLangFilter.setOnClickListener { showLangDialog() }
        binding.swipeRefresh.setOnRefreshListener { loadSources() }

        // After a rotation: the same rows at once, so the list finds its place.
        if (allSources.isNotEmpty()) applyFilters()
        loadSources()
    }

    private fun loadSources() {
        viewLifecycleOwner.lifecycleScope.launch {
            runCatching { container.suwayomiApi.sources() }
                .onSuccess { list ->
                    if (_binding == null) return@onSuccess
                    allSources = list
                    applyFilters()
                }
                .onFailure { error ->
                    if (_binding != null) {
                        header.emptyText.visibility = View.VISIBLE
                        header.emptyText.text = "No se pudieron cargar las fuentes: ${error.readable()}"
                    }
                }
            if (_binding != null) binding.swipeRefresh.isRefreshing = false
        }
    }

    private fun applyFilters() {
        val pinned = container.prefs.pinnedSourceIds
        val langs = container.prefs.selectedLanguages
        val q = FormatUtils.normalizeForSearch(query)

        val filtered = allSources.filter { src ->
            val matchLang = langs.isEmpty() || src.lang in langs
            val matchQ = q.isEmpty() || FormatUtils.normalizeForSearch(src.displayName).contains(q)
            matchLang && matchQ
        }.sortedWith(compareByDescending<SourceItem> { it.id in pinned }.thenBy { it.lang }.thenBy { it.displayName })

        header.emptyText.visibility = if (filtered.isEmpty()) View.VISIBLE else View.GONE
        header.emptyText.text = getString(R.string.browse_empty)
        adapter.submitList(filtered)
    }

    private fun showLangDialog() {
        val langs = allSources.map { it.lang }.distinct().sortedBy(FormatUtils::languageName)
        if (langs.isEmpty()) return
        val selected = container.prefs.selectedLanguages
        val checked = BooleanArray(langs.size) { langs[it] in selected }
        val names = langs.map(FormatUtils::languageName).toTypedArray()
        Dialogs.builder(requireContext())
            .setTitle(R.string.browse_languages)
            .setMultiChoiceItems(names, checked) { _, which, isChecked -> checked[which] = isChecked }
            .setPositiveButton("Aplicar") { _, _ ->
                container.prefs.selectedLanguages = langs.filterIndexed { i, _ -> checked[i] }.toSet()
                applyFilters()
            }
            .setNeutralButton("Todos") { _, _ ->
                container.prefs.selectedLanguages = emptySet()
                applyFilters()
            }
            .show()
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
        _header = null
    }

    private class SourcesAdapter(
        private val isPinned: (String) -> Boolean,
        private val resolveIcon: (String?) -> String?,
        private val onTogglePin: (SourceItem) -> Unit,
        private val onClick: (SourceItem) -> Unit,
    ) : RecyclerView.Adapter<SourcesAdapter.VH>() {

        private val items = ArrayList<SourceItem>()

        fun submitList(list: List<SourceItem>) {
            items.clear()
            items.addAll(list)
            notifyDataSetChanged()
        }

        override fun getItemCount(): Int = items.size

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH =
            VH(ItemSourceRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun onBindViewHolder(holder: VH, position: Int) {
            val item = items[position]
            holder.binding.name.text = item.displayName
            val adult = if (item.contentWarning == "NSFW") " · +18" else ""
            holder.binding.lang.text = FormatUtils.languageName(item.lang) + adult
            val iconUrl = resolveIcon(item.iconUrl)
            if (!iconUrl.isNullOrBlank()) holder.binding.icon.load(iconUrl) else holder.binding.icon.setImageDrawable(null)
            val pinned = isPinned(item.id)
            holder.binding.btnPin.setColorFilter(
                if (pinned) holder.itemView.context.obi() else holder.itemView.context.getColor(R.color.text_muted),
            )
            holder.binding.btnPin.setOnClickListener { onTogglePin(item) }
            holder.binding.root.setOnClickListener { onClick(item) }
        }

        class VH(val binding: ItemSourceRowBinding) : RecyclerView.ViewHolder(binding.root)
    }
}

/** The sources and what was typed to find one, kept across a rotation. */
internal class BrowseModel : ViewModel() {
    var sources: List<SourceItem> = emptyList()
    var query = ""
}
