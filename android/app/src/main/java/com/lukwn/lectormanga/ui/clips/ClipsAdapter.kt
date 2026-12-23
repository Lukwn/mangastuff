package com.lukwn.lectormanga.ui.clips

import android.content.res.ColorStateList
import android.util.TypedValue
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.clips.Clip
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.data.network.BookmarkedChapter
import com.lukwn.lectormanga.data.network.ChapterManga
import com.lukwn.lectormanga.databinding.ItemBookmarkChapterBinding
import com.lukwn.lectormanga.databinding.ItemBookmarkMangaBinding
import com.lukwn.lectormanga.ui.common.loadCover
import com.lukwn.lectormanga.ui.common.obi
import java.time.LocalDate

sealed interface ClipsRow {
    /** Loading, empty or failed; tapping a failed one tries again. */
    data class Status(val text: String, val retry: Boolean = false) : ClipsRow
    data class Wall(val row: WallRow<Clip>, val width: Int) : ClipsRow
    data class Manga(val manga: ChapterManga) : ClipsRow
    data class Chapter(val chapter: BookmarkedChapter) : ClipsRow
}

class ClipsAdapter(
    private val resolveUrl: (String?) -> String?,
    private val onRetry: () -> Unit,
    private val onOpenClip: (Clip) -> Unit,
    private val onOpenManga: (ChapterManga) -> Unit,
    private val onOpenChapter: (BookmarkedChapter) -> Unit,
    private val onToggle: (BookmarkedChapter) -> Unit,
) : ListAdapter<ClipsRow, RecyclerView.ViewHolder>(DIFF) {

    override fun getItemViewType(position: Int): Int = when (getItem(position)) {
        is ClipsRow.Status -> R.layout.item_clips_status
        is ClipsRow.Wall -> R.layout.item_clips_row
        is ClipsRow.Manga -> R.layout.item_bookmark_manga
        is ClipsRow.Chapter -> R.layout.item_bookmark_chapter
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(viewType, parent, false)
        return object : RecyclerView.ViewHolder(view) {}
    }

    override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
        val view = holder.itemView
        when (val row = getItem(position)) {
            is ClipsRow.Status -> {
                (view as TextView).text = row.text
                view.setOnClickListener(if (row.retry) View.OnClickListener { onRetry() } else null)
                view.isClickable = row.retry
            }
            is ClipsRow.Wall -> (view as ClipRowView).bind(row.row, row.width, resolveUrl, onOpenClip)
            is ClipsRow.Manga -> bindManga(ItemBookmarkMangaBinding.bind(view), row.manga)
            is ClipsRow.Chapter -> bindChapter(ItemBookmarkChapterBinding.bind(view), row.chapter)
        }
    }

    private fun bindManga(b: ItemBookmarkMangaBinding, manga: ChapterManga) {
        b.title.text = manga.title
        b.cover.loadCover(null, resolveUrl(manga.cover))
        b.root.setOnClickListener { onOpenManga(manga) }
    }

    private fun bindChapter(b: ItemBookmarkChapterBinding, chapter: BookmarkedChapter) {
        val context = b.root.context
        val label = bookmarkLabel(chapter)
        val status = bookmarkStatus(chapter, LocalDate.now())
        b.number.visibility = if (label.number == null) View.GONE else View.VISIBLE
        b.number.text = label.number
        b.number.setTextSize(TypedValue.COMPLEX_UNIT_SP, if ((label.number?.length ?: 0) > 4) 26f else 36f)
        b.title.visibility = if (label.title.isEmpty()) View.GONE else View.VISIBLE
        b.title.text = label.title
        b.status.text = status
        b.info.contentDescription = "${chapter.name}. $status"
        b.info.setOnClickListener { onOpenChapter(chapter) }
        b.root.alpha = if (chapter.isBookmarked) 1f else 0.45f
        b.marker.setImageResource(if (chapter.isBookmarked) R.drawable.ic_bookmark else R.drawable.ic_bookmark_outline)
        b.marker.imageTintList = ColorStateList.valueOf(context.obi())
        b.marker.contentDescription = context.getString(
            if (chapter.isBookmarked) R.string.bookmarks_remove else R.string.bookmarks_add,
            chapter.name,
        )
        b.marker.setOnClickListener { onToggle(chapter) }
    }

    private companion object {
        val DIFF = object : DiffUtil.ItemCallback<ClipsRow>() {
            override fun areItemsTheSame(a: ClipsRow, b: ClipsRow): Boolean = when (a) {
                is ClipsRow.Status -> b is ClipsRow.Status
                is ClipsRow.Wall -> b is ClipsRow.Wall && a.row.boxes.first().item.id == b.row.boxes.first().item.id
                is ClipsRow.Manga -> b is ClipsRow.Manga && a.manga.id == b.manga.id
                is ClipsRow.Chapter -> b is ClipsRow.Chapter && a.chapter.id == b.chapter.id
            }

            override fun areContentsTheSame(a: ClipsRow, b: ClipsRow): Boolean = a == b
        }
    }
}
