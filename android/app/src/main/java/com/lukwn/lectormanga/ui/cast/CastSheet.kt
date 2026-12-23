package com.lukwn.lectormanga.ui.cast

import android.content.res.Configuration
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.fragment.app.FragmentManager
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.lukwn.lectormanga.AppContainer
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.network.CastMember
import com.lukwn.lectormanga.databinding.ItemCastPersonBinding
import com.lukwn.lectormanga.ui.common.loadCover
import com.lukwn.lectormanga.ui.common.readable
import com.lukwn.lectormanga.ui.widget.SheetFragment
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** A row of the sheet. */
sealed interface CastRow {
    data object Title : CastRow
    data class Heading(val text: Int) : CastRow
    data class Person(val member: CastMember) : CastRow
    data object Loading : CastRow
    data object Empty : CastRow
    data class Failed(val error: String) : CastRow
    data object Retry : CastRow
}

/** Main characters, then the rest; a group without anyone is not there. */
fun castRows(cast: List<CastMember>): List<CastRow> {
    if (cast.isEmpty()) return listOf(CastRow.Title, CastRow.Empty)
    val (main, rest) = cast.partition { it.role == "MAIN" }
    return buildList {
        add(CastRow.Title)
        listOf(R.string.cast_main to main, R.string.cast_supporting to rest).forEach { (heading, people) ->
            if (people.isEmpty()) return@forEach
            add(CastRow.Heading(heading))
            people.forEach { add(CastRow.Person(it)) }
        }
    }
}

/** What the sheet has loaded, kept through a rotation. */
class CastModel : ViewModel() {
    private val mutable = MutableStateFlow(listOf(CastRow.Title, CastRow.Loading))
    val rows: StateFlow<List<CastRow>> = mutable.asStateFlow()
    private var started = false

    fun start(container: AppContainer, mangaId: Int) {
        if (!started) load(container, mangaId)
        started = true
    }

    fun load(container: AppContainer, mangaId: Int) {
        mutable.value = listOf(CastRow.Title, CastRow.Loading)
        viewModelScope.launch {
            mutable.value = try {
                val manga = container.suwayomiApi.manga(mangaId)
                val mediaId = container.recommendations.aniListId(manga.id, manga.title, manga.meta)
                castRows(mediaId?.let { container.aniListApi.fetchCast(it) }.orEmpty())
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                listOf(CastRow.Title, CastRow.Failed(e.readable()), CastRow.Retry)
            }
        }
    }
}

/** Who is in a manga: portraits and names, nothing that spoils. */
class CastSheet : SheetFragment() {

    private var list: RecyclerView? = null

    override fun onCreateContent(inflater: LayoutInflater, parent: ViewGroup): View =
        RecyclerView(inflater.context).also { list = it }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val list = list ?: return
        val container = (requireActivity().application as LectorMangaApp).container
        val mangaId = requireArguments().getInt(ARG_MANGA_ID)
        val model = ViewModelProvider(this)[CastModel::class.java]
        val adapter = CastAdapter { model.load(container, mangaId) }
        list.layoutManager = GridLayoutManager(list.context, columns()).apply {
            spanSizeLookup = object : GridLayoutManager.SpanSizeLookup() {
                override fun getSpanSize(position: Int): Int =
                    if (adapter.currentList.getOrNull(position) is CastRow.Person) 1 else spanCount
            }
        }
        list.itemAnimator = null
        list.clipToPadding = false
        val side = resources.getDimensionPixelSize(R.dimen.gutter_list)
        list.setPadding(side, 0, side, resources.getDimensionPixelSize(R.dimen.gutter))
        list.adapter = adapter
        model.start(container, mangaId)
        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) { model.rows.collect(adapter::submitList) }
        }
    }

    private fun columns(): Int = if (resources.configuration.screenWidthDp >= 600) 5 else 3

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        (list?.layoutManager as? GridLayoutManager)?.spanCount = columns()
    }

    override fun onDestroyView() {
        super.onDestroyView()
        list = null
    }

    companion object {
        private const val ARG_MANGA_ID = "manga_id"
        const val TAG = "cast"

        fun show(fragmentManager: FragmentManager, mangaId: Int) {
            CastSheet()
                .apply { arguments = Bundle().apply { putInt(ARG_MANGA_ID, mangaId) } }
                .show(fragmentManager, TAG)
        }
    }
}

private class CastAdapter(private val onRetry: () -> Unit) : ListAdapter<CastRow, RecyclerView.ViewHolder>(DIFF) {

    /** Each kind of row has its own layout, which is its view type. */
    override fun getItemViewType(position: Int): Int = when (getItem(position)) {
        is CastRow.Title -> R.layout.item_cast_title
        is CastRow.Heading -> R.layout.item_cast_heading
        is CastRow.Person -> R.layout.item_cast_person
        is CastRow.Loading -> R.layout.item_home_loading
        is CastRow.Empty, is CastRow.Failed -> R.layout.item_cast_message
        is CastRow.Retry -> R.layout.item_cast_retry
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder =
        object : RecyclerView.ViewHolder(LayoutInflater.from(parent.context).inflate(viewType, parent, false)) {}

    override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
        val view = holder.itemView
        when (val row = getItem(position)) {
            is CastRow.Heading -> (view as TextView).setText(row.text)
            is CastRow.Empty -> (view as TextView).setText(R.string.cast_empty)
            is CastRow.Failed -> (view as TextView).text = view.context.getString(R.string.cast_failed, row.error)
            is CastRow.Retry -> view.findViewById<View>(R.id.btn_cast_retry).setOnClickListener { onRetry() }
            is CastRow.Person -> ItemCastPersonBinding.bind(view).apply {
                val member = row.member
                portrait.loadCover(null, member.imageUrl)
                name.text = member.name.full ?: member.name.native
                nativeName.text = member.name.native
                nativeName.visibility =
                    if (member.name.full == null || member.name.native.isNullOrBlank()) View.GONE else View.VISIBLE
            }
            is CastRow.Title, is CastRow.Loading -> Unit
        }
    }

    private companion object {
        val DIFF = object : DiffUtil.ItemCallback<CastRow>() {
            override fun areItemsTheSame(oldItem: CastRow, newItem: CastRow) = oldItem == newItem
            override fun areContentsTheSame(oldItem: CastRow, newItem: CastRow) = true
        }
    }
}
