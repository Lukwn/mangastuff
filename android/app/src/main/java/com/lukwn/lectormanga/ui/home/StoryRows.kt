package com.lukwn.lectormanga.ui.home

import android.graphics.Paint
import android.util.TypedValue
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.discover.LibraryIndex
import com.lukwn.lectormanga.data.discover.StoryGroup
import com.lukwn.lectormanga.data.discover.StoryKind
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.databinding.PartStoryRowBinding

/** A title of a story row; [manga] when it is in the library. */
data class StoryLink(val title: String, val media: DiscoverMedia, val manga: MangaCard?)

data class StoryRow(val kind: StoryKind, val links: List<StoryLink>)

fun storyRows(groups: List<StoryGroup>, library: LibraryIndex?): List<StoryRow> = groups.map { group ->
    StoryRow(
        group.kind,
        group.media.map { media ->
            val owned = library?.matching(media)
            StoryLink(owned?.title ?: media.displayTitle(), media, owned)
        },
    )
}

/** «Precuela», «Secuela»…, each with its titles as links. */
fun ViewGroup.showStory(rows: List<StoryRow>, onOpen: (StoryLink) -> Unit) {
    removeAllViews()
    visibility = if (rows.isEmpty()) View.GONE else View.VISIBLE
    val inflater = LayoutInflater.from(context)
    rows.forEach { row ->
        val binding = PartStoryRowBinding.inflate(inflater, this, false)
        val label = when (row.kind) {
            StoryKind.PREQUEL -> R.plurals.story_prequel
            StoryKind.SEQUEL -> R.plurals.story_sequel
            StoryKind.PARENT -> R.plurals.story_parent
        }
        binding.label.text = resources.getQuantityString(label, row.links.size)
        row.links.forEach { link ->
            val view = TextView(context, null, 0, R.style.Text).apply {
                text = link.title
                setTextColor(context.getColor(R.color.text_soft))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                paintFlags = paintFlags or Paint.UNDERLINE_TEXT_FLAG
                val vertical = (6 * resources.displayMetrics.density).toInt()
                setPadding(0, vertical, 0, vertical)
                val ripple = TypedValue()
                context.theme.resolveAttribute(android.R.attr.selectableItemBackground, ripple, true)
                foreground = context.getDrawable(ripple.resourceId)
                isFocusable = true
                setOnClickListener { onOpen(link) }
            }
            binding.links.addView(
                view,
                LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT),
            )
        }
        addView(binding.root)
    }
}
