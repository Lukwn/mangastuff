package com.lukwn.lectormanga.ui.common

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.ConcatAdapter
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import coil.dispose
import coil.load
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.databinding.ItemMangaCardBinding
import com.lukwn.lectormanga.ui.widget.CoverView
import com.lukwn.lectormanga.ui.widget.ViewAdapter
import java.io.File

data class UiMangaCard(
    val key: String,
    val title: String,
    val coverUrl: String? = null,
    val coverFilePath: String? = null,
    val unreadBadge: String? = null,
    val secondaryBadge: String? = null,
    val subtitle: String? = null,
    /** What [unreadBadge] means, when it is not just the chapters left. */
    val unreadDescription: String? = null,
)

fun DiscoverMedia.toUiCard(subtitle: String? = null) = UiMangaCard(
    key = id.toString(),
    title = displayTitle(),
    coverUrl = bestCover(),
    secondaryBadge = averageScore?.let { "$it%" },
    subtitle = subtitle,
)

/** The cover saved with the downloads if there is one; otherwise the one of the server. */
fun CoverView.loadCover(filePath: String?, url: String?) {
    val local = filePath?.let(::File)?.takeIf { it.exists() }
    when {
        local != null -> load(local)
        !url.isNullOrBlank() -> load(url)
        else -> {
            dispose()
            setImageDrawable(null)
        }
    }
}

/** Covers in a grid, or in a row if they have a [fixedWidthDp]. */
class MangaCardAdapter(
    private val fixedWidthDp: Int? = null,
    private val onClick: (UiMangaCard) -> Unit,
) : ListAdapter<UiMangaCard, MangaCardAdapter.VH>(DIFF) {

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
        val binding = ItemMangaCardBinding.inflate(LayoutInflater.from(parent.context), parent, false)
        if (fixedWidthDp != null) {
            binding.root.layoutParams.width = (fixedWidthDp * parent.resources.displayMetrics.density).toInt()
        }
        return VH(binding)
    }

    override fun onBindViewHolder(holder: VH, position: Int) {
        val item = getItem(position)
        holder.bind(item)
        // Not in the holder: rows share theirs, and each one opens something different.
        holder.itemView.setOnClickListener { onClick(item) }
    }

    class VH(private val binding: ItemMangaCardBinding) : RecyclerView.ViewHolder(binding.root) {
        fun bind(item: UiMangaCard) {
            binding.title.text = item.title
            binding.subtitle.text = item.subtitle
            binding.subtitle.visibility = if (item.subtitle.isNullOrBlank()) View.GONE else View.VISIBLE
            binding.cover.tab = item.unreadBadge
            binding.cover.note = item.secondaryBadge
            // The labels are painted, so they have to be said some other way.
            binding.cover.contentDescription =
                listOfNotNull(item.unreadDescription ?: item.unreadBadge?.let { "$it sin leer" }, item.secondaryBadge)
                    .joinToString().ifEmpty { null }
            binding.cover.loadCover(item.coverFilePath, item.coverUrl)
        }
    }

    companion object {
        private val DIFF = object : DiffUtil.ItemCallback<UiMangaCard>() {
            override fun areItemsTheSame(oldItem: UiMangaCard, newItem: UiMangaCard) = oldItem.key == newItem.key
            override fun areContentsTheSame(oldItem: UiMangaCard, newItem: UiMangaCard) = oldItem == newItem
        }
    }
}

/** Columns of about the size of a cover in a row, on any screen. The [header] scrolls with them. */
fun RecyclerView.setUpCoverGrid(cards: MangaCardAdapter, header: View? = null): GridLayoutManager {
    itemAnimator = null
    setHasFixedSize(true)
    val columns = coverColumns()
    val layout = GridLayoutManager(context, columns)
    layoutManager = layout
    if (header == null) {
        adapter = cards
    } else {
        layout.spanSizeLookup = object : GridLayoutManager.SpanSizeLookup() {
            override fun getSpanSize(position: Int): Int = if (position == 0) columns else 1
        }
        adapter = ConcatAdapter(ViewAdapter(header), cards)
    }
    return layout
}

fun RecyclerView.setUpCoverRow() {
    itemAnimator = null
    layoutManager = LinearLayoutManager(context, LinearLayoutManager.HORIZONTAL, false).apply {
        initialPrefetchItemCount = 4
        recycleChildrenOnDetach = true
    }
}

fun RecyclerView.coverColumns(): Int {
    val widthDp = resources.configuration.screenWidthDp
    return when {
        widthDp >= 900 -> 7
        widthDp >= 600 -> 5
        else -> 3
    }
}
