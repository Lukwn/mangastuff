package com.lukwn.lectormanga.ui.home

import android.os.Parcelable
import android.util.TypedValue
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.TextView
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.network.SourceItem
import com.lukwn.lectormanga.databinding.ItemHomeNewsBinding
import com.lukwn.lectormanga.databinding.ItemHomeNewsHeaderBinding
import com.lukwn.lectormanga.databinding.ItemHomeHeroBinding
import com.lukwn.lectormanga.databinding.ItemHomeTitleBinding
import com.lukwn.lectormanga.databinding.ItemMangaCardBinding
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.common.setUpCoverRow
import com.lukwn.lectormanga.ui.issue.IssueFront
import com.lukwn.lectormanga.ui.widget.FlowGroup

sealed interface HomeRow {
    val key: String

    data object Search : HomeRow {
        override val key = "search"
    }

    /** The manga read last, to go on with one tap. */
    data class Hero(
        val card: UiMangaCard,
        val left: Int,
        val percentRead: Int,
        val chapterId: Int,
        val chapter: String,
    ) : HomeRow {
        override val key = "hero"
    }

    data class Title(
        val text: String,
        val action: Action? = null,
        val size: Size = Size.NORMAL,
        /** Tells apart two titles with the same text. */
        val id: String? = null,
        /** A second link, before [action]. */
        val secondary: Action? = null,
    ) : HomeRow {
        override val key = "title:${id ?: text}"

        enum class Size(val sp: Float) { SMALL(22f), NORMAL(34f), BIG(64f) }
    }

    data class NewsHeader(val summary: String, val issue: Teaser? = null) : HomeRow {
        override val key = "news"
    }

    /** The weekly issue, inside «Nuevo»: what it says, its front page and its button. */
    data class Teaser(val text: String, val front: IssueFront, val button: String)

    /** A manga of «Nuevo»; the [last] one closes the yellow block. */
    data class NewsItem(val card: UiMangaCard, val number: String, val whenText: String, val last: Boolean) : HomeRow {
        override val key = "news:${card.key}"
    }

    data class Shelf(override val key: String, val cards: List<UiMangaCard>, val inLibrary: Boolean) : HomeRow

    data class Origins(val selected: String) : HomeRow {
        override val key = "origins"
    }

    data object Loading : HomeRow {
        override val key = "loading"
    }

    data class Message(val text: String, val action: Action? = null) : HomeRow {
        override val key = "message:$text"
    }

    /** One result of the catalogue; the only row that is not as wide as the screen. */
    data class Result(val card: UiMangaCard) : HomeRow {
        override val key = "result:${card.key}"
    }

    sealed interface Action {
        data object History : Action
        data object Clips : Action
        data object Filters : Action
        data object CloseBrowse : Action
        data object ShowHidden : Action
        data object Retry : Action
        /** Looks [query] up in the sources; only for rows of text. */
        data class Search(val query: String) : Action
        data class SeeAll(val sort: String) : Action
        data class OpenSource(val source: SourceItem) : Action
    }
}

/**
 * The whole home screen (and the global search) as one list: only what is on screen exists, however
 * many shelves or results there are, and the cards that scroll out are used again by the next shelf.
 */
class HomeAdapter(
    private val onSearch: () -> Unit = {},
    private val onOrigin: (String) -> Unit = {},
    private val onContinue: (HomeRow.Hero) -> Unit = {},
    private val onIssue: () -> Unit = {},
    private val onOpen: (card: UiMangaCard, inLibrary: Boolean) -> Unit,
    private val onAction: (HomeRow.Action) -> Unit,
) : ListAdapter<HomeRow, RecyclerView.ViewHolder>(DIFF) {

    private val cardPool = RecyclerView.RecycledViewPool().apply { setMaxRecycledViews(0, 24) }
    private val shelfPositions = HashMap<String, Parcelable?>()

    override fun getItemViewType(position: Int): Int = when (getItem(position)) {
        is HomeRow.Search -> R.layout.item_home_search
        is HomeRow.Hero -> R.layout.item_home_hero
        is HomeRow.Title -> R.layout.item_home_title
        is HomeRow.Shelf -> R.layout.item_home_shelf
        is HomeRow.Origins -> R.layout.item_home_origins
        is HomeRow.Loading -> R.layout.item_home_loading
        is HomeRow.Message -> R.layout.item_home_message
        is HomeRow.Result -> R.layout.item_manga_card
        is HomeRow.NewsHeader -> R.layout.item_home_news_header
        is HomeRow.NewsItem -> R.layout.item_home_news
    }

    fun isFullWidth(position: Int): Boolean = getItemViewType(position) != R.layout.item_manga_card

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(viewType, parent, false)
        return when (viewType) {
            R.layout.item_home_search -> {
                view.setOnClickListener { onSearch() }
                PlainVH(view)
            }
            R.layout.item_home_hero -> HeroVH(ItemHomeHeroBinding.bind(view))
            R.layout.item_home_title -> TitleVH(ItemHomeTitleBinding.bind(view))
            R.layout.item_home_shelf -> ShelfVH(view as RecyclerView)
            R.layout.item_home_origins -> OriginsVH(view as FlowGroup)
            R.layout.item_manga_card -> MangaCardAdapter.VH(ItemMangaCardBinding.bind(view))
            R.layout.item_home_news_header -> NewsHeaderVH(ItemHomeNewsHeaderBinding.bind(view))
            R.layout.item_home_news -> NewsVH(ItemHomeNewsBinding.bind(view))
            else -> PlainVH(view)
        }
    }

    override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
        when (val row = getItem(position)) {
            is HomeRow.Hero -> (holder as HeroVH).bind(row)
            is HomeRow.Title -> (holder as TitleVH).bind(row)
            is HomeRow.Shelf -> (holder as ShelfVH).bind(row)
            is HomeRow.Origins -> (holder as OriginsVH).bind(row)
            is HomeRow.Message -> {
                (holder.itemView as TextView).text = row.text
                holder.itemView.setOnClickListener(row.action?.let { action -> View.OnClickListener { onAction(action) } })
                holder.itemView.isClickable = row.action != null
            }
            is HomeRow.Result -> {
                (holder as MangaCardAdapter.VH).bind(row.card)
                holder.itemView.setOnClickListener { onOpen(row.card, false) }
            }
            is HomeRow.NewsHeader -> (holder as NewsHeaderVH).bind(row)
            is HomeRow.NewsItem -> (holder as NewsVH).bind(row)
            HomeRow.Search, HomeRow.Loading -> Unit
        }
    }

    override fun onViewRecycled(holder: RecyclerView.ViewHolder) {
        if (holder is ShelfVH) holder.rememberPosition()
    }

    private class PlainVH(view: View) : RecyclerView.ViewHolder(view)

    private inner class HeroVH(private val b: ItemHomeHeroBinding) : RecyclerView.ViewHolder(b.root) {
        fun bind(row: HomeRow.Hero) {
            b.title.text = row.card.title
            b.meta.text = b.root.resources.getQuantityString(R.plurals.home_left, row.left, row.left)
            b.progress.progress = row.percentRead
            b.btnContinue.text = b.root.context.getString(R.string.manga_continue_reading, row.chapter)
            b.art.show(row.card.coverUrl)
            b.btnContinue.setOnClickListener { onContinue(row) }
            b.btnSearch.setOnClickListener { onSearch() }
            b.root.setOnClickListener { onOpen(row.card, true) }
        }
    }

    private inner class NewsHeaderVH(private val b: ItemHomeNewsHeaderBinding) : RecyclerView.ViewHolder(b.root) {
        fun bind(row: HomeRow.NewsHeader) {
            val issue = row.issue
            b.summary.text = issue?.text ?: row.summary
            b.issue.visibility = if (issue == null) View.GONE else View.VISIBLE
            if (issue == null) return
            b.issueCover.show(issue.front)
            b.btnIssue.text = issue.button
            b.issueCover.setOnClickListener { onIssue() }
            b.btnIssue.setOnClickListener { onIssue() }
        }
    }

    private inner class NewsVH(private val b: ItemHomeNewsBinding) : RecyclerView.ViewHolder(b.root) {
        fun bind(row: HomeRow.NewsItem) {
            b.number.text = row.number
            b.number.setTextSize(TypedValue.COMPLEX_UNIT_SP, if (row.number.length > 4) 38f else 52f)
            b.title.text = row.card.title
            b.whenText.text = row.whenText
            val root = b.root
            val bottom = ((if (row.last) 40 else 12) * root.resources.displayMetrics.density).toInt()
            root.setPadding(root.paddingLeft, root.paddingTop, root.paddingRight, bottom)
            root.setOnClickListener { onOpen(row.card, true) }
        }
    }

    private inner class TitleVH(private val b: ItemHomeTitleBinding) : RecyclerView.ViewHolder(b.root) {
        fun bind(row: HomeRow.Title) {
            b.title.text = row.text
            b.title.setTextSize(TypedValue.COMPLEX_UNIT_SP, row.size.sp)
            showAction(b.actionSecondary, row.secondary)
            showAction(b.action, row.action)
        }

        private fun showAction(button: Button, action: HomeRow.Action?) {
            button.visibility = if (action == null) View.GONE else View.VISIBLE
            if (action == null) return
            button.setText(
                when (action) {
                    HomeRow.Action.History -> R.string.history_title
                    HomeRow.Action.Clips -> R.string.clips_title
                    HomeRow.Action.Filters -> R.string.home_filters
                    HomeRow.Action.CloseBrowse -> R.string.home_browse_close
                    HomeRow.Action.ShowHidden -> R.string.home_hidden_restore_action
                    HomeRow.Action.Retry -> R.string.action_retry
                    is HomeRow.Action.SeeAll, is HomeRow.Action.OpenSource, is HomeRow.Action.Search -> R.string.home_see_all
                },
            )
            button.setOnClickListener { onAction(action) }
        }
    }

    private inner class OriginsVH(private val group: FlowGroup) : RecyclerView.ViewHolder(group) {
        init {
            group.onChecked = { id -> onOrigin(ORIGINS.getValue(id)) }
        }

        fun bind(row: HomeRow.Origins) = group.check(ORIGINS.entries.first { it.value == row.selected }.key)
    }

    private inner class ShelfVH(private val list: RecyclerView) : RecyclerView.ViewHolder(list) {
        private var row: HomeRow.Shelf? = null
        private val cards = MangaCardAdapter(fixedWidthDp = 122) { card -> row?.let { onOpen(card, it.inLibrary) } }

        init {
            list.setUpCoverRow()
            list.setRecycledViewPool(cardPool)
            list.adapter = cards
        }

        fun bind(next: HomeRow.Shelf) {
            val sameShelf = row?.key == next.key
            row = next
            if (sameShelf) {
                // A card that arrives before the first one would be left out of sight.
                val atStart = !list.canScrollHorizontally(-1)
                cards.submitList(next.cards) { if (atStart) list.scrollToPosition(0) }
                return
            }
            // Without this the cards of the previous shelf would be compared with these.
            cards.submitList(null)
            cards.submitList(next.cards) {
                val saved = shelfPositions[next.key]
                if (saved != null) list.layoutManager?.onRestoreInstanceState(saved) else list.scrollToPosition(0)
            }
        }

        fun rememberPosition() {
            row?.let { shelfPositions[it.key] = list.layoutManager?.onSaveInstanceState() }
            row = null
        }
    }

    private companion object {
        val ORIGINS = mapOf(
            R.id.chip_origin_all to "ALL",
            R.id.chip_origin_jp to "JP",
            R.id.chip_origin_kr to "KR",
            R.id.chip_origin_cn to "CN",
        )

        val DIFF = object : DiffUtil.ItemCallback<HomeRow>() {
            override fun areItemsTheSame(oldItem: HomeRow, newItem: HomeRow) = oldItem.key == newItem.key
            override fun areContentsTheSame(oldItem: HomeRow, newItem: HomeRow) = oldItem == newItem

            // The same row with other cards: update it without a flash.
            override fun getChangePayload(oldItem: HomeRow, newItem: HomeRow): Any = Unit
        }
    }
}
