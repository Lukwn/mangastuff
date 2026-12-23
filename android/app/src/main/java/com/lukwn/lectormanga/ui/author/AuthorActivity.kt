package com.lukwn.lectormanga.ui.author

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.widget.RadioButton
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.ConcatAdapter
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.data.discover.AuthorWork
import com.lukwn.lectormanga.data.discover.Authors
import com.lukwn.lectormanga.data.discover.LibraryIndex
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.network.StaffPage
import com.lukwn.lectormanga.databinding.ActivityAuthorBinding
import com.lukwn.lectormanga.databinding.ItemAuthorHeaderBinding
import com.lukwn.lectormanga.ui.browse.GlobalSearchActivity
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.common.coverColumns
import com.lukwn.lectormanga.ui.common.toUiCard
import com.lukwn.lectormanga.ui.home.DiscoverPreviewSheet
import com.lukwn.lectormanga.ui.home.HomeAdapter
import com.lukwn.lectormanga.ui.home.HomeRow
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import com.lukwn.lectormanga.ui.widget.ViewAdapter
import kotlinx.coroutines.launch

/** Everything an author has made: first what the library has, then the rest, from AniList. */
class AuthorActivity : FragmentActivity() {

    private lateinit var binding: ActivityAuthorBinding
    private lateinit var header: ItemAuthorHeaderBinding
    private val container get() = (application as LectorMangaApp).container
    private val model by lazy { ViewModelProvider(this)[AuthorModel::class.java] }
    private lateinit var adapter: HomeAdapter

    private var mangaId = 0
    private var mangaTitle = ""
    private var authorName: String? = null
    private var index: LibraryIndex? = null
    private var media: Map<String, DiscoverMedia> = emptyMap()
    private var shownArt: String? = null
    private var shownCreators: List<Int> = emptyList()
    private var chipIds: List<Int> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityAuthorBinding.inflate(layoutInflater)
        setContentView(binding.root)
        WindowInsetsHelper.applyEdgeToEdge(activity = this, root = binding.root, topView = binding.root)

        mangaId = intent.getIntExtra(EXTRA_MANGA_ID, 0)
        mangaTitle = intent.getStringExtra(EXTRA_TITLE).orEmpty()
        authorName = intent.getStringExtra(EXTRA_AUTHOR)?.takeIf { it.isNotBlank() }
        binding.btnBack.setOnClickListener { finish() }

        adapter = HomeAdapter(onOpen = { card, _ -> open(card) }, onAction = ::runAction)

        val columns = binding.recycler.coverColumns()
        val layout = GridLayoutManager(this, columns)
        layout.spanSizeLookup = object : GridLayoutManager.SpanSizeLookup() {
            override fun getSpanSize(position: Int): Int =
                if (position == 0 || adapter.isFullWidth(position - 1)) columns else 1
        }
        binding.recycler.layoutManager = layout
        // The list needs its layout first.
        header = ItemAuthorHeaderBinding.inflate(layoutInflater, binding.recycler, false)
        header.creators.onChecked = { id -> model.select(chipIds.indexOf(id)) }
        binding.recycler.itemAnimator = null
        binding.recycler.adapter = ConcatAdapter(ViewAdapter(header.root), adapter)
        // The bar is only its button until the header goes out of sight.
        binding.recycler.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrolled(recyclerView: RecyclerView, dx: Int, dy: Int) {
                val gone = layout.findFirstVisibleItemPosition() > 0
                binding.toolbarTitle.visibility = if (gone) View.VISIBLE else View.INVISIBLE
                binding.topBar.setBackgroundColor(if (gone) getColor(R.color.bg_app) else Color.TRANSPARENT)
            }
        })

        model.start(container, mangaId, authorName)
        // Before the first layout: after a rotation the list finds its place.
        render()
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { model.changes.collect { render() } }
        }
    }

    override fun onRestart() {
        super.onRestart()
        model.refreshLibrary()
    }

    private fun render() {
        val creators = model.creators
        val page = model.page
        val error = model.error
        val index = LibraryIndex(model.library, System.currentTimeMillis() / 1000L).also { this.index = it }
        val works = page?.let { Authors.worksOf(it.works) { media -> media in index } }.orEmpty()

        // AniList may not know yet that the manga of this page is one of the library's.
        val current = model.library.firstOrNull { it.id == mangaId }
        fun owned(work: AuthorWork) = current?.takeIf { work.media.id == model.mediaId } ?: index.matching(work.media)
        val mine = works.mapNotNull(::owned).distinctBy { it.id }
            .sortedWith(compareByDescending<MangaCard> { it.lastReadAt() }.thenBy { it.title.lowercase() })
        val rest = works.filter { owned(it) == null }

        showHeader(page, works, mine.size)
        media = rest.associate { it.media.id.toString() to it.media }

        val rows = buildList {
            val missing = creators != null && creators.isEmpty()
            when {
                error != null -> {
                    add(HomeRow.Message(error))
                    add(HomeRow.Message(getString(R.string.action_retry), HomeRow.Action.Retry))
                    add(searchRow())
                }
                missing -> {
                    add(HomeRow.Message(getString(R.string.author_unknown)))
                    add(searchRow())
                }
                page == null -> add(HomeRow.Loading)
                works.isEmpty() -> {
                    add(HomeRow.Message(getString(R.string.author_no_works)))
                    add(searchRow())
                }
                else -> {
                    if (mine.isNotEmpty()) {
                        add(HomeRow.Title(getString(R.string.author_in_library)))
                        mine.forEach { add(HomeRow.Result(libraryCard(it))) }
                    }
                    if (rest.isNotEmpty()) {
                        add(HomeRow.Title(getString(R.string.author_more)))
                        rest.forEach { work ->
                            val about = listOfNotNull(work.media.startDate?.year?.toString(), work.role)
                            add(HomeRow.Result(work.media.toUiCard(about.joinToString(" · ").ifEmpty { null })))
                        }
                    }
                }
            }
        }
        adapter.submitList(rows)
    }

    private fun showHeader(page: StaffPage?, works: List<AuthorWork>, inLibrary: Int) {
        val creators = model.creators.orEmpty()
        val creator = creators.getOrNull(model.selected)
        val name = page?.staff?.name?.full ?: creator?.name?.full ?: authorName ?: mangaTitle
        val headline = header.headline
        headline.mangaTitle.text = name
        binding.toolbarTitle.text = name

        val native = page?.staff?.name?.native ?: creator?.name?.native
        headline.mangaAuthor.text = native
        headline.mangaAuthor.visibility = if (native.isNullOrBlank()) View.GONE else View.VISIBLE

        val about = if (page == null) {
            ""
        } else {
            val count = resources.getQuantityString(R.plurals.author_works, works.size, works.size)
            listOfNotNull(
                if (inLibrary > 0) getString(R.string.author_count, count, inLibrary) else count,
                page.staff.yearsActive?.firstOrNull()?.let { getString(R.string.author_since, it) },
            ).joinToString("\n")
        }
        headline.mangaMeta.text = about
        headline.mangaMeta.visibility = if (about.isEmpty()) View.GONE else View.VISIBLE

        // The most popular one with a banner; without the author, the manga it came from.
        val art = works.firstNotNullOfOrNull { it.media.bannerImage }
            ?: works.firstOrNull()?.media?.bestCover()
            ?: model.mangaCover.takeIf { page != null || (model.creators != null && creator == null) }
        if (art != shownArt) {
            shownArt = art
            headline.art.show(art)
        }

        showCreators()
    }

    private fun showCreators() {
        val creators = model.creators.orEmpty().takeIf { it.size > 1 }.orEmpty()
        val ids = creators.map { it.id }
        if (ids != shownCreators) {
            shownCreators = ids
            header.creators.removeAllViews()
            chipIds = creators.map { creator ->
                val chip = RadioButton(this, null, 0, R.style.Chip).apply {
                    id = View.generateViewId()
                    text = creator.name.full ?: creator.name.native
                }
                header.creators.addView(
                    chip,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    resources.getDimensionPixelSize(R.dimen.chip_height),
                )
                chip.id
            }
        }
        header.creators.visibility = if (ids.isEmpty()) View.GONE else View.VISIBLE
        chipIds.getOrNull(model.selected)?.let(header.creators::check)
    }

    private fun searchRow(): HomeRow {
        val name = model.creators?.getOrNull(model.selected)?.name?.full ?: authorName ?: mangaTitle
        return HomeRow.Message(getString(R.string.author_search, name), HomeRow.Action.Search(name))
    }

    private fun libraryCard(manga: MangaCard): UiMangaCard {
        val reached = manga.latestReadChapter?.chapterNumber?.takeIf { it >= 0 }
        val progress = when {
            manga.unreadCount == 0 -> getString(R.string.author_read)
            reached != null -> getString(R.string.home_reached, FormatUtils.chapterNumber(reached))
            else -> getString(R.string.author_not_started)
        }
        return UiMangaCard(
            key = LIBRARY_KEY + manga.id,
            title = manga.title,
            coverUrl = container.suwayomiApi.resolveUrl(manga.cover),
            subtitle = progress,
        )
    }

    private fun open(card: UiMangaCard) {
        if (card.key.startsWith(LIBRARY_KEY)) {
            val id = card.key.removePrefix(LIBRARY_KEY).toInt()
            startActivity(MangaDetailActivity.createIntent(this, id, card.title, card.coverUrl))
        } else {
            media[card.key]?.let(::openPreview)
        }
    }

    private fun openPreview(media: DiscoverMedia) {
        DiscoverPreviewSheet.show(
            fragmentManager = supportFragmentManager,
            media = media,
            inLibrary = index?.contains(media) == true,
            onOpenSimilar = ::openPreview,
        )
    }

    private fun runAction(action: HomeRow.Action) {
        when (action) {
            HomeRow.Action.Retry -> model.load()
            is HomeRow.Action.Search -> startActivity(GlobalSearchActivity.createIntent(this, action.query))
            else -> Unit
        }
    }

    companion object {
        private const val LIBRARY_KEY = "lib:"
        private const val EXTRA_MANGA_ID = "manga_id"
        private const val EXTRA_TITLE = "title"
        private const val EXTRA_AUTHOR = "author"

        fun createIntent(context: Context, mangaId: Int, title: String, authorName: String? = null): Intent =
            Intent(context, AuthorActivity::class.java).apply {
                putExtra(EXTRA_MANGA_ID, mangaId)
                putExtra(EXTRA_TITLE, title)
                putExtra(EXTRA_AUTHOR, authorName)
            }
    }
}
