package com.lukwn.lectormanga.ui.home

import android.graphics.Typeface
import android.os.Parcelable
import android.text.SpannableString
import android.text.Spanned
import android.text.style.StyleSpan
import android.text.style.UnderlineSpan
import android.util.TypedValue
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import coil.load
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.discover.LeadReason
import com.lukwn.lectormanga.data.network.SourceItem
import com.lukwn.lectormanga.databinding.ItemHomeBecauseBinding
import com.lukwn.lectormanga.databinding.ItemHomeFactBinding
import com.lukwn.lectormanga.databinding.ItemHomeNewsBinding
import com.lukwn.lectormanga.databinding.ItemHomeRankMoreBinding
import com.lukwn.lectormanga.databinding.ItemHomeRankRowBinding
import com.lukwn.lectormanga.databinding.ItemHomeRankTopBinding
import com.lukwn.lectormanga.databinding.PartHomeRankEntryBinding
import com.lukwn.lectormanga.databinding.ItemHomeNewsHeaderBinding
import com.lukwn.lectormanga.databinding.ItemHomeHeroBinding
import com.lukwn.lectormanga.databinding.ItemHomeTitleBinding
import com.lukwn.lectormanga.databinding.ItemMangaCardBinding
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.common.setUpCoverRow
import com.lukwn.lectormanga.ui.issue.IssueFront
import com.lukwn.lectormanga.ui.widget.CoverGrid
import com.lukwn.lectormanga.ui.widget.FlowGroup
import com.lukwn.lectormanga.ui.widget.InkTitle
import com.lukwn.lectormanga.ui.widget.OneInkView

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

        enum class Size(val sp: Float) { SMALL(22f), NORMAL(34f), LARGE(48f), BIG(64f) }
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

    /** The big recommendation; [paper] is the colour of its page. */
    data class Lead(
        val card: UiMangaCard,
        val bannerUrl: String?,
        val paper: Int,
        val reason: LeadReason,
        val facts: List<Fact>,
    ) : HomeRow {
        override val key = "lead"
    }

    data class Fact(val label: Int, val value: String)

    data object LeadSkeleton : HomeRow {
        override val key = "skeleton"
    }

    /** A fixed grid of covers from AniList, in [columns]. */
    data class Covers(override val key: String, val cards: List<UiMangaCard>, val columns: Int) : HomeRow

    /** The «Si te gusta» blocks, one above the other or side by side. */
    data class Spread(val blocks: List<Because>) : HomeRow {
        override val key = "because"
    }

    /** [manga] is the one of the library drawn in one ink, if it is there. */
    data class Because(val title: String, val manga: UiMangaCard?, val cards: List<UiMangaCard>)

    /** The top of «Popular», with its number one. */
    data class RankTop(val card: UiMangaCard) : HomeRow {
        override val key = "rank:top"
    }

    /** One line of the list, with a second entry on wide screens. */
    data class RankRow(val start: Ranked, val end: Ranked?, val columns: Int) : HomeRow {
        override val key = "rank:${start.position}"
    }

    data class Ranked(val position: Int, val card: UiMangaCard)

    data object RankMore : HomeRow {
        override val key = "rank:more"
    }

    data object Links : HomeRow {
        override val key = "links"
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
        data class SeeAll(val sort: String, val status: String = "ALL") : Action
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
    private val onLookUp: (UiMangaCard) -> Unit = {},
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
        is HomeRow.Lead -> R.layout.item_home_lead
        is HomeRow.LeadSkeleton -> R.layout.item_home_lead_skeleton
        is HomeRow.Covers -> R.layout.item_home_covers
        is HomeRow.Spread -> R.layout.item_home_spread
        is HomeRow.RankTop -> R.layout.item_home_rank_top
        is HomeRow.RankRow -> R.layout.item_home_rank_row
        is HomeRow.RankMore -> R.layout.item_home_rank_more
        is HomeRow.Links -> R.layout.item_home_links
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
            R.layout.item_home_lead -> LeadVH(view)
            R.layout.item_home_spread -> SpreadVH(view as LinearLayout)
            R.layout.item_home_rank_top -> RankTopVH(ItemHomeRankTopBinding.bind(view))
            R.layout.item_home_rank_row -> RankRowVH(ItemHomeRankRowBinding.bind(view))
            R.layout.item_home_rank_more -> {
                ItemHomeRankMoreBinding.bind(view).rankAll.setOnClickListener { onAction(HomeRow.Action.SeeAll("TRENDING")) }
                PlainVH(view)
            }
            R.layout.item_home_links -> {
                link(view, R.id.link_airing, HomeRow.Action.SeeAll("POPULAR", "RELEASING"))
                link(view, R.id.link_score, HomeRow.Action.SeeAll("SCORE"))
                link(view, R.id.link_genre, HomeRow.Action.Filters)
                link(view, R.id.link_new, HomeRow.Action.SeeAll("NEW"))
                PlainVH(view)
            }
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
            is HomeRow.Lead -> (holder as LeadVH).bind(row)
            is HomeRow.Covers -> (holder.itemView as CoverGrid).run {
                columns = row.columns
                show(row.cards) { onOpen(it, false) }
                requestLayout()
            }
            is HomeRow.Spread -> (holder as SpreadVH).bind(row)
            is HomeRow.RankTop -> (holder as RankTopVH).bind(row)
            is HomeRow.RankRow -> (holder as RankRowVH).bind(row)
            HomeRow.Search, HomeRow.Loading, HomeRow.LeadSkeleton, HomeRow.RankMore, HomeRow.Links -> Unit
        }
    }

    private fun link(row: View, id: Int, action: HomeRow.Action) =
        row.findViewById<View>(id).setOnClickListener { onAction(action) }

    override fun onViewRecycled(holder: RecyclerView.ViewHolder) {
        if (holder is ShelfVH) holder.rememberPosition()
    }

    private class PlainVH(view: View) : RecyclerView.ViewHolder(view)

    /** Its variants by width share the ids; the illustration is only on wide screens. */
    private inner class LeadVH(view: View) : RecyclerView.ViewHolder(view) {
        private val cover: ImageView = view.findViewById(R.id.lead_cover)
        private val art: ImageView? = view.findViewById(R.id.lead_art)
        private val ink: OneInkView? = view.findViewById(R.id.lead_ink)
        private val rule: View? = view.findViewById(R.id.lead_ink_rule)
        private val block: View = view.findViewById(R.id.lead_block)
        private val title: InkTitle = view.findViewById(R.id.lead_title)
        private val reason: TextView = view.findViewById(R.id.lead_reason)
        private val facts: LinearLayout = view.findViewById(R.id.lead_facts)
        private val open: View = view.findViewById(R.id.lead_open)
        private val search: View = view.findViewById(R.id.lead_search)

        fun bind(row: HomeRow.Lead) {
            val card = row.card
            cover.load(card.coverUrl)
            cover.contentDescription = card.title
            art?.visibility = if (row.bannerUrl == null) View.GONE else View.VISIBLE
            ink?.visibility = if (row.bannerUrl == null) View.VISIBLE else View.GONE
            rule?.visibility = if (row.bannerUrl == null) View.VISIBLE else View.GONE
            if (row.bannerUrl != null) art?.load(row.bannerUrl)
            ink?.show(card.coverUrl.takeIf { row.bannerUrl == null }, row.paper)
            block.setBackgroundColor(row.paper)
            title.text = card.title
            reason.text = highlighted(row.reason)
            row.facts.forEachIndexed { i, fact ->
                val line = facts.getChildAt(i)?.let(ItemHomeFactBinding::bind)
                    ?: ItemHomeFactBinding.inflate(LayoutInflater.from(facts.context), facts, true)
                line.root.visibility = View.VISIBLE
                line.factLabel.setText(fact.label)
                line.factValue.text = fact.value
            }
            for (i in row.facts.size until facts.childCount) facts.getChildAt(i).visibility = View.GONE
            cover.setOnClickListener { onOpen(card, false) }
            open.setOnClickListener { onOpen(card, false) }
            search.setOnClickListener { onLookUp(card) }
        }

        private fun highlighted(reason: LeadReason) = SpannableString(reason.text).apply {
            var from = 0
            for (part in reason.highlights) {
                val start = reason.text.indexOf(part, from)
                if (start < 0) continue
                from = start + part.length
                setSpan(StyleSpan(Typeface.BOLD), start, from, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                setSpan(UnderlineSpan(), start, from, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        }
    }

    private inner class SpreadVH(private val row: LinearLayout) : RecyclerView.ViewHolder(row) {
        fun bind(spread: HomeRow.Spread) {
            val sideBySide = row.orientation == LinearLayout.HORIZONTAL
            // Alone on a wide screen, it takes the whole width with its covers in one row.
            val alone = sideBySide && spread.blocks.size == 1
            while (row.childCount < spread.blocks.size) {
                val block = ItemHomeBecauseBinding.inflate(LayoutInflater.from(row.context), row, false)
                if (sideBySide) {
                    (block.root.layoutParams as LinearLayout.LayoutParams).apply {
                        width = 0
                        weight = 1f
                    }
                }
                row.addView(block.root)
            }
            for (i in 0 until row.childCount) {
                val child = row.getChildAt(i)
                val because = spread.blocks.getOrNull(i)
                child.visibility = if (because == null) View.GONE else View.VISIBLE
                if (because == null) continue
                val block = ItemHomeBecauseBinding.bind(child)
                if (sideBySide) {
                    val inkShare = if (alone) 0.18f else 0.3f
                    weigh(block.becauseInk.parent as View, inkShare)
                    weigh(block.becauseGrid, 1 - inkShare)
                    block.becauseGrid.columns = if (alone) 6 else 3
                }
                bind(block, because)
            }
        }

        private fun weigh(view: View, share: Float) {
            (view.layoutParams as LinearLayout.LayoutParams).weight = share
            view.requestLayout()
        }

        private fun bind(b: ItemHomeBecauseBinding, because: HomeRow.Because) {
            val manga = because.manga
            b.becauseTitle.text = because.title
            b.becauseInk.visibility = if (manga == null) View.GONE else View.VISIBLE
            b.becauseInk.show(manga?.coverUrl)
            b.becauseInk.contentDescription =
                manga?.let { row.context.getString(R.string.home_open_manga, it.title) }
            b.becauseInk.setOnClickListener(manga?.let { View.OnClickListener { _ -> onOpen(manga, true) } })
            b.becauseGrid.show(because.cards) { onOpen(it, false) }
        }
    }

    private inner class RankTopVH(private val b: ItemHomeRankTopBinding) : RecyclerView.ViewHolder(b.root) {
        fun bind(row: HomeRow.RankTop) {
            b.rankCover.load(row.card.coverUrl)
            b.rankTitle.text = row.card.title
            b.rankFirst.contentDescription = "1. ${row.card.title}"
            b.rankFirst.setOnClickListener { onOpen(row.card, false) }
        }
    }

    private inner class RankRowVH(private val b: ItemHomeRankRowBinding) : RecyclerView.ViewHolder(b.root) {
        fun bind(row: HomeRow.RankRow) {
            bind(b.entryStart, row.start)
            val end = row.end
            b.entryEnd.root.visibility = when {
                end != null -> View.VISIBLE
                row.columns > 1 -> View.INVISIBLE
                else -> View.GONE
            }
            if (end != null) bind(b.entryEnd, end)
        }

        private fun bind(entry: PartHomeRankEntryBinding, ranked: HomeRow.Ranked) {
            val card = ranked.card
            entry.entryNumber.text = ranked.position.toString()
            entry.entryCover.load(card.coverUrl)
            entry.entryTitle.text = card.title
            entry.entryGenres.text = card.subtitle
            entry.entryGenres.visibility = if (card.subtitle == null) View.GONE else View.VISIBLE
            entry.root.setOnClickListener { onOpen(card, false) }
        }
    }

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
