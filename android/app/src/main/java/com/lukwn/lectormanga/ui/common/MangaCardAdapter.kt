package com.lukwn.lectormanga.ui.common

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.RecyclerView
import coil.load
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.databinding.ItemMangaCardBinding
import java.io.File

data class UiMangaCard(
    val key: String,
    val title: String,
    val coverUrl: String? = null,
    val coverFilePath: String? = null,
    val unreadBadge: String? = null,
    val secondaryBadge: String? = null,
    val subtitle: String? = null,
)

fun DiscoverMedia.toUiCard(subtitle: String? = null) = UiMangaCard(
    key = id.toString(),
    title = displayTitle(),
    coverUrl = bestCover(),
    secondaryBadge = averageScore?.let { "$it%" },
    subtitle = subtitle,
)

class MangaCardAdapter(
    private val fixedWidthDp: Int? = null,
    private val onClick: (UiMangaCard) -> Unit,
) : RecyclerView.Adapter<MangaCardAdapter.VH>() {

    private val items = ArrayList<UiMangaCard>()

    fun submitList(newItems: List<UiMangaCard>) {
        items.clear()
        items.addAll(newItems)
        notifyDataSetChanged()
    }

    override fun getItemCount(): Int = items.size

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
        val binding = ItemMangaCardBinding.inflate(LayoutInflater.from(parent.context), parent, false)
        if (fixedWidthDp != null) {
            val density = parent.resources.displayMetrics.density
            val lp = binding.root.layoutParams ?: ViewGroup.LayoutParams(
                (fixedWidthDp * density).toInt(),
                ViewGroup.LayoutParams.WRAP_CONTENT,
            )
            lp.width = (fixedWidthDp * density).toInt()
            binding.root.layoutParams = lp
        }
        return VH(binding, onClick)
    }

    override fun onBindViewHolder(holder: VH, position: Int) {
        holder.bind(items[position])
    }

    class VH(
        private val binding: ItemMangaCardBinding,
        private val onClick: (UiMangaCard) -> Unit,
    ) : RecyclerView.ViewHolder(binding.root) {
        fun bind(item: UiMangaCard) {
            binding.title.text = item.title
            if (!item.subtitle.isNullOrBlank()) {
                binding.subtitle.visibility = View.VISIBLE
                binding.subtitle.text = item.subtitle
            } else {
                binding.subtitle.visibility = View.GONE
            }

            if (!item.unreadBadge.isNullOrBlank()) {
                binding.badgeUnread.visibility = View.VISIBLE
                binding.badgeUnread.text = item.unreadBadge
            } else {
                binding.badgeUnread.visibility = View.GONE
            }

            if (!item.secondaryBadge.isNullOrBlank()) {
                binding.badgeSecondary.visibility = View.VISIBLE
                binding.badgeSecondary.text = item.secondaryBadge
            } else {
                binding.badgeSecondary.visibility = View.GONE
            }

            val localFile = item.coverFilePath?.let { File(it) }?.takeIf { it.exists() }
            if (localFile != null) {
                binding.cover.load(localFile)
            } else if (!item.coverUrl.isNullOrBlank()) {
                binding.cover.load(item.coverUrl)
            } else {
                binding.cover.setImageDrawable(null)
            }

            binding.root.setOnClickListener { onClick(item) }
        }
    }
}
