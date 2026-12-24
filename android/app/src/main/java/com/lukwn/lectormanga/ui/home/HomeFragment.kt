package com.lukwn.lectormanga.ui.home

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.fragment.app.Fragment
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.data.covers.ownCoverId
import com.lukwn.lectormanga.data.db.LocalMangaSummary
import com.lukwn.lectormanga.data.discover.DiscoverPage
import com.lukwn.lectormanga.data.discover.DiscoverGenres
import com.lukwn.lectormanga.data.discover.LibraryIndex
import com.lukwn.lectormanga.data.discover.PersonalShelves
import com.lukwn.lectormanga.data.discover.RecommendedItem
import com.lukwn.lectormanga.data.discover.RecommendationRepository
import com.lukwn.lectormanga.data.discover.Recommender
import com.lukwn.lectormanga.data.discover.authorsLabel
import com.lukwn.lectormanga.data.discover.genresLabel
import com.lukwn.lectormanga.data.discover.layoutDiscover
import com.lukwn.lectormanga.data.discover.leadReason
import com.lukwn.lectormanga.data.discover.volumesLabel
import com.lukwn.lectormanga.data.library.IssueRepository
import com.lukwn.lectormanga.data.library.isGathering
import com.lukwn.lectormanga.data.library.seriesLeft
import com.lukwn.lectormanga.data.network.DiscoverHomeData
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.data.storage.CoverStore
import com.lukwn.lectormanga.databinding.FragmentHomeBinding
import com.lukwn.lectormanga.ui.browse.GlobalSearchActivity
import com.lukwn.lectormanga.ui.clips.ClipsActivity
import com.lukwn.lectormanga.ui.common.ChapterLabel
import com.lukwn.lectormanga.ui.common.Dialogs
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.TEXT_CONTRAST
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.common.coverColumns
import com.lukwn.lectormanga.ui.common.kept
import com.lukwn.lectormanga.ui.common.paperOf
import com.lukwn.lectormanga.ui.common.toUiCard
import com.lukwn.lectormanga.ui.history.HistoryActivity
import com.lukwn.lectormanga.ui.issue.IssueActivity
import com.lukwn.lectormanga.ui.issue.front
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import com.lukwn.lectormanga.ui.widget.FlowGroup
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch

class HomeFragment : Fragment() {

    private var _binding: FragmentHomeBinding? = null
    private val binding get() = _binding!!
    private val container get() = (requireActivity().application as LectorMangaApp).container
    private lateinit var adapter: HomeAdapter

    private val model by lazy { ViewModelProvider(this)[HomeModel::class.java] }

    private var selectedOrigin: String = "ALL"
    private var selectedStatus by kept(::model, HomeModel::status)
    private var selectedGenres by kept(::model, HomeModel::genres)
    private var selectedTags by kept(::model, HomeModel::tags)

    /** The catalogue: a whole shelf, or what the filters find. */
    private var browseSort by kept(::model, HomeModel::browseSort)
    private var browsePage by kept(::model, HomeModel::browsePage)
    private var browseHasNext by kept(::model, HomeModel::browseHasNext)
    private val browseItems get() = model.browseItems

    private var offline by kept(::model, HomeModel::offline)
    private var downloaded by kept(::model, HomeModel::downloaded)
    private var library by kept(::model, HomeModel::library)
    private var discover by kept(::model, HomeModel::discover)
    private var discoverLoading = false
    private var discoverError by kept(::model, HomeModel::discoverError)
    private var discoverJob: Job? = null
    private var personal by kept(::model, HomeModel::personal)
    private var personalJob: Job? = null
    private var issue by kept(::model, HomeModel::issue)
    private var issueJob: Job? = null

    /** Changes of own covers already on screen. */
    private var seenCovers = 0
    /** Changes of «Juntar capítulos» already on screen. */
    private var seenBatches = 0

    /** What is on screen from AniList, to open it. */
    private val shownMedia = HashMap<String, DiscoverMedia>()

    /** Fallback of «Para ti» for a library with too little to go on. */
    private var genreShelf by kept(::model, HomeModel::genreShelf)

    /** Leaving a catalogue goes back to «Descubrir», where it was opened, not to the top. */
    private var toDiscover = false

    private val leaveBrowse = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = closeBrowse()
    }

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = FragmentHomeBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        selectedOrigin = container.prefs.homeOrigin
        adapter = HomeAdapter(
            onSearch = { startActivity(GlobalSearchActivity.createIntent(requireContext(), "")) },
            onOrigin = ::changeOrigin,
            onContinue = { hero ->
                val id = hero.card.key.toInt()
                startActivity(ReaderActivity.createIntent(requireContext(), id, hero.card.title, hero.chapterId))
            },
            onIssue = { startActivity(IssueActivity.createIntent(requireContext())) },
            onLookUp = ::lookUp,
            onOpen = ::openCard,
            onAction = ::runAction,
        )
        val columns = binding.recycler.coverColumns()
        val layout = GridLayoutManager(requireContext(), columns)
        layout.spanSizeLookup = object : GridLayoutManager.SpanSizeLookup() {
            override fun getSpanSize(position: Int): Int = if (adapter.isFullWidth(position)) columns else 1
        }
        binding.recycler.layoutManager = layout
        binding.recycler.itemAnimator = null
        binding.recycler.adapter = adapter
        binding.recycler.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrolled(recyclerView: RecyclerView, dx: Int, dy: Int) {
                val nearEnd = layout.findLastVisibleItemPosition() >= adapter.itemCount - columns * 2
                if (dy > 0 && nearEnd && isBrowsing() && browseHasNext && !discoverLoading && discoverError == null) {
                    loadBrowsePage(browsePage + 1)
                }
            }
        })
        binding.swipeRefresh.setOnRefreshListener { loadAll(fresh = true) }
        requireActivity().onBackPressedDispatcher.addCallback(viewLifecycleOwner, leaveBrowse)

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                // Coming back from reading it, it may say something else.
                loadIssue()
                launch {
                    container.db.localLibraryDao().observeDownloadedSummaries().collect {
                        downloaded = it
                        render()
                    }
                }
                launch { container.recommendations.hidden.drop(1).collect { render() } }
                launch {
                    container.ownCovers.changes.collect { if (it != seenCovers && !offline) loadLibrary() }
                }
                launch {
                    container.batches.changes.collect { if (it != seenBatches && !offline) loadLibrary() }
                }
            }
        }

        if (discover == null && browseItems.isEmpty() && library.isEmpty()) loadAll() else showRetained()
    }

    /** After a rotation: the same rows at once, so the list finds its place, and no request repeated. */
    private fun showRetained() {
        // Asked for but not answered before the rotation.
        if (genreShelf != null && genreShelf?.items == null) genreShelf = null
        offline = offline || container.prefs.offlineMode
        leaveBrowse.isEnabled = isBrowsing()
        render()
        if (!container.prefs.offlineMode) loadLibrary()
        if (if (isBrowsing()) browseItems.isEmpty() else discover == null) loadDiscover()
    }

    private fun loadAll(fresh: Boolean = false) {
        binding.swipeRefresh.isRefreshing = false
        offline = container.prefs.offlineMode
        if (!offline) loadLibrary()
        loadDiscover(fresh)
    }

    private fun loadLibrary() {
        seenCovers = container.ownCovers.changes.value
        seenBatches = container.batches.changes.value
        viewLifecycleOwner.lifecycleScope.launch {
            runCatching { container.suwayomiApi.libraryMangas() }
                .onSuccess { mangas ->
                    offline = false
                    library = mangas
                    loadPersonal()
                    loadIssue()
                }
                .onFailure {
                    ensureActive()
                    offline = true
                    library = emptyList()
                    issue = null
                }
            render()
        }
    }

    /** An extra over the other shelves: if AniList or the server fail, it is just not there. */
    private fun loadPersonal() {
        personalJob?.cancel()
        personalJob = viewLifecycleOwner.lifecycleScope.launch {
            runCatching { container.recommendations.refreshHidden() }
            val result = runCatching { container.recommendations.personal(library) }.getOrNull()
            ensureActive()
            personal = result ?: RecommendationRepository.Personal()
            render()
        }
    }

    /** Another extra: until it is known, or if it fails, «Nuevo» is as always. */
    private fun loadIssue() {
        if (library.isEmpty() || offline || container.prefs.offlineMode) return
        val mangas = library
        issueJob?.cancel()
        issueJob = viewLifecycleOwner.lifecycleScope.launch {
            val found = runCatching { container.issues.current(mangas) }.getOrNull()
            ensureActive()
            issue = found
            render()
        }
    }

    private fun teaser(): HomeRow.Teaser? {
        val current = issue?.takeIf { it.status != IssueRepository.Status.DONE && !offline } ?: return null
        val found = current.issue
        val new = current.status == IssueRepository.Status.NEW
        val left = seriesLeft(found).size
        return HomeRow.Teaser(
            text = if (new) {
                getString(R.string.issue_out, found.number, found.series.size)
            } else {
                resources.getQuantityString(R.plurals.issue_going, left, found.number, left)
            },
            front = found.front(requireContext(), container.suwayomiApi::resolveUrl),
            button = getString(if (new) R.string.issue_open else R.string.issue_resume),
        )
    }

    private fun loadGenreShelf(origin: String, genres: List<String>) {
        // Set before asking, so that rendering again does not repeat the request.
        genreShelf = HomeModel.GenreShelf(origin, genres, null)
        viewLifecycleOwner.lifecycleScope.launch {
            val items = runCatching {
                container.aniListApi
                    .fetchDiscoverBrowse(1, origin, genres, emptyList(), "ALL", "SCORE", withStaff = true)
                    .items
            }.getOrNull().orEmpty()
            ensureActive()
            if (origin != selectedOrigin) return@launch
            genreShelf = HomeModel.GenreShelf(origin, genres, items)
            render()
        }
    }

    private fun isBrowsing(): Boolean =
        browseSort != null || selectedStatus != "ALL" || selectedGenres.isNotEmpty() || selectedTags.isNotEmpty()

    private fun changeOrigin(origin: String) {
        if (origin == selectedOrigin) return
        selectedOrigin = origin
        container.prefs.homeOrigin = origin
        discover = null
        loadDiscover()
    }

    private fun closeBrowse() {
        toDiscover = isBrowsing()
        browseSort = null
        selectedStatus = "ALL"
        selectedGenres = emptySet()
        selectedTags = emptySet()
        loadDiscover()
    }

    private fun loadDiscover(fresh: Boolean = false) {
        discoverJob?.cancel()
        browseItems.clear()
        browseHasNext = false
        leaveBrowse.isEnabled = isBrowsing()
        if (isBrowsing()) loadBrowsePage(1) else loadShelves(fresh)
    }

    private fun loadShelves(fresh: Boolean = false) {
        val origin = selectedOrigin
        load {
            discover = container.aniListApi.fetchDiscoverHome(origin, fresh)
        }
    }

    private fun loadBrowsePage(page: Int) = load {
        val result = container.aniListApi.fetchDiscoverBrowse(
            page = page,
            origin = selectedOrigin,
            genres = selectedGenres.toList(),
            tags = selectedTags.toList(),
            status = selectedStatus,
            sort = browseSort ?: "TRENDING",
        )
        // AniList moves things between pages while they are being read.
        result.items.forEach { browseItems.putIfAbsent(it.id, it) }
        browsePage = page
        browseHasNext = result.hasNextPage
    }

    private fun load(request: suspend () -> Unit) {
        discoverLoading = true
        discoverError = null
        render()
        discoverJob = viewLifecycleOwner.lifecycleScope.launch {
            val failure = runCatching { request() }.exceptionOrNull()
            // Replaced by another request, which is now the one that says how it goes.
            ensureActive()
            discoverLoading = false
            discoverError = failure?.let {
                // Not our server: its own errors must not be blamed on it.
                val limited = it.message?.startsWith("AniList ha limitado") == true
                (if (limited) "${it.message} " else "AniList no responde. ") + "Toca para reintentar."
            }
            render()
        }
    }

    private fun runAction(action: HomeRow.Action) {
        when (action) {
            HomeRow.Action.History -> startActivity(Intent(requireContext(), HistoryActivity::class.java))
            HomeRow.Action.Clips -> startActivity(ClipsActivity.createIntent(requireContext()))
            HomeRow.Action.Filters -> showFiltersDialog()
            HomeRow.Action.CloseBrowse -> closeBrowse()
            HomeRow.Action.ShowHidden -> showHiddenDialog()
            HomeRow.Action.Retry -> if (isBrowsing()) loadBrowsePage(if (browseItems.isEmpty()) 1 else browsePage + 1) else loadShelves()
            is HomeRow.Action.SeeAll -> {
                browseSort = action.sort
                selectedStatus = action.status
                loadDiscover()
                // The link may be far down; the catalogue starts at its top.
                binding.recycler.scrollToPosition(0)
            }
            // Only the search results have it.
            is HomeRow.Action.OpenSource, is HomeRow.Action.Search -> Unit
        }
    }

    /** The screen for whatever is loaded; called again as each part arrives. */
    private fun render() {
        if (_binding == null) return
        shownMedia.clear()
        // Before the first layout the place is still to be restored.
        val atTop = binding.recycler.isLaidOut && !binding.recycler.canScrollVertically(-1)
        adapter.submitList(
            buildList {
                // The illustration has its own button to search.
                val hero = if (isBrowsing()) null else hero()
                add(hero ?: HomeRow.Search)
                if (offline) add(HomeRow.Message(getString(R.string.offline_banner)))
                if (isBrowsing()) {
                    addBrowse()
                } else {
                    addLibrary(hero)
                    add(HomeRow.Title(getString(R.string.home_discover), HomeRow.Action.Filters, HomeRow.Title.Size.BIG))
                    add(HomeRow.Origins(selectedOrigin))
                    addShelves()
                }
                discoverError?.let { add(HomeRow.Message(it, HomeRow.Action.Retry)) }
                // The shelves hold their place with a skeleton.
                if (discoverLoading && isBrowsing()) add(HomeRow.Loading)
            },
        ) {
            // The list keeps in place what was on screen, so what arrives above would not be seen. With
            // an offset because scrollToPosition may leave a row this tall aligned to the bottom.
            if (_binding == null || !(atTop || toDiscover)) return@submitList
            val place = if (toDiscover) adapter.currentList.indexOfFirst { it is HomeRow.Origins } - 1 else 0
            if (!discoverLoading) toDiscover = false
            (binding.recycler.layoutManager as GridLayoutManager).scrollToPositionWithOffset(maxOf(0, place), 0)
        }
    }

    private fun started() = library.filter { it.lastReadAt() > 0L }

    private fun halfRead() = started()
        .filter { it.unreadCount > 0 && !isGathering(it) }
        .sortedByDescending { it.lastReadAt() }
        .take(17)

    private fun hero(): HomeRow.Hero? {
        val manga = halfRead().firstOrNull() ?: return null
        val next = manga.firstUnreadChapter ?: return null
        val read = manga.latestReadChapter?.chapterNumber?.coerceAtLeast(0.0) ?: 0.0
        return HomeRow.Hero(
            card = toUiCard(manga),
            left = manga.unreadCount,
            percentRead = (read * 100 / (read + manga.unreadCount)).toInt(),
            chapterId = next.id,
            chapter = ChapterLabel.reference(next.name, next.chapterNumber),
        )
    }

    private fun MutableList<HomeRow>.addLibrary(hero: HomeRow.Hero?) {
        // With everything read there is nothing to continue, but there is history.
        if (started().isNotEmpty()) {
            add(
                HomeRow.Title(
                    getString(R.string.home_continue_reading),
                    HomeRow.Action.History,
                    secondary = HomeRow.Action.Clips,
                ),
            )
            val rest = halfRead().filter { it.id.toString() != hero?.card?.key }
            if (rest.isNotEmpty()) add(HomeRow.Shelf("continue", rest.map(::toUiCard), inLibrary = true))
        }
        addNews()
        if (downloaded.isNotEmpty()) {
            add(HomeRow.Title(getString(R.string.home_downloaded)))
            add(HomeRow.Shelf("downloaded", downloaded.map(::toUiCard), inLibrary = true))
        }
    }

    private fun MutableList<HomeRow>.addNews() {
        val news = HomeNews.of(library, System.currentTimeMillis()) ?: return
        add(HomeRow.NewsHeader(news.summary, teaser()))
        news.items.forEachIndexed { index, item ->
            add(HomeRow.NewsItem(toUiCard(item.manga), item.number, item.whenText, index == news.items.lastIndex))
        }
    }

    /** «Descubrir» appears at once: until everything it needs is here, only its place. */
    private fun MutableList<HomeRow>.addShelves() {
        val data = personal
        val home = discover
        val noLibrary = offline || container.prefs.offlineMode
        if ((data == null && !noLibrary) || (home == null && discoverError == null)) {
            if (discoverError == null) add(HomeRow.LeadSkeleton)
            return
        }
        val hidden = container.recommendations.hidden.value
        val shelves = data?.let { container.recommendations.shelves(it, library, hidden, selectedOrigin) }
            ?: PersonalShelves()
        var forYou = shelves.forYou
        var genreLabels = emptyList<String>()
        if (forYou.size < MIN_FOR_YOU) {
            // AniList requires every genre given, so more than two leaves almost nothing.
            val genres = DiscoverGenres.top(library, 2)
            forYou = emptyList()
            if (genres.isNotEmpty()) {
                val shelf = genreShelf
                if (shelf == null || shelf.origin != selectedOrigin) {
                    loadGenreShelf(selectedOrigin, genres)
                    add(HomeRow.LeadSkeleton)
                    return
                }
                val items = shelf.items
                if (items == null) {
                    add(HomeRow.LeadSkeleton)
                    return
                }
                forYou = items.map { RecommendedItem(it, emptyList()) }
                genreLabels = shelf.genres.map { DiscoverGenres.label(it) }
            }
        }
        val index = LibraryIndex(library, System.currentTimeMillis() / 1000L)
        val page = layoutDiscover(
            forYou = forYou,
            because = shelves.because,
            trending = home?.trending.orEmpty(),
            newReleases = home?.newReleases.orEmpty(),
            isKnown = { it in index || it.id in hidden },
        )
        addPage(page, genreLabels, index)
        add(HomeRow.Links)
        if (hidden.isNotEmpty()) {
            add(HomeRow.Title(getString(R.string.home_hidden_count, hidden.size), HomeRow.Action.ShowHidden))
        }
    }

    private fun MutableList<HomeRow>.addPage(page: DiscoverPage, genreLabels: List<String>, index: LibraryIndex) {
        page.lead?.let { add(leadRow(it, genreLabels)) }
        val columns = resources.getInteger(R.integer.discover_columns)
        if (page.more.isNotEmpty()) {
            add(HomeRow.Title(getString(R.string.home_more_for_you)))
            val cards = page.more.map { card(it.media, Recommender.reasonLabel(it.reasons).ifEmpty { null }) }
            add(HomeRow.Covers("covers:more", cards, columns))
        }
        if (page.because.isNotEmpty()) {
            val blocks = page.because.map { shelf ->
                // Its id may not be saved yet the first time: then, by its title.
                val manga = index.matching(shelf.mediaId)
                    ?: library.firstOrNull { Recommender.cleanTitle(it.title) == shelf.title }
                HomeRow.Because(
                    title = getString(R.string.home_because, shelf.title),
                    manga = manga?.let(::toUiCard),
                    cards = shelf.items.map { card(it, volumesLabel(it)) },
                )
            }
            add(HomeRow.Spread(blocks))
        }
        addRanking(page.popular)
        if (page.newReleases.isNotEmpty()) {
            add(HomeRow.Title(getString(R.string.home_recent), size = HomeRow.Title.Size.LARGE))
            val cards = page.newReleases.map { card(it, genresLabel(it, 2, selectedOrigin)) }
            add(HomeRow.Covers("covers:new", cards, resources.getInteger(R.integer.discover_new_columns)))
        }
    }

    private fun MutableList<HomeRow>.addRanking(popular: List<DiscoverMedia>) {
        val first = popular.firstOrNull() ?: return
        add(HomeRow.RankTop(card(first, genresLabel(first, 2, selectedOrigin))))
        val entries = popular.drop(1).mapIndexed { i, media ->
            HomeRow.Ranked(i + 2, card(media, genresLabel(media, 2, selectedOrigin)))
        }
        // Down the first column and then down the second.
        val columns = resources.getInteger(R.integer.rank_columns)
        val height = (entries.size + columns - 1) / columns
        for (row in 0 until height) {
            add(HomeRow.RankRow(entries[row], entries.getOrNull(row + height).takeIf { columns > 1 }, columns))
        }
        add(HomeRow.RankMore)
    }

    private fun leadRow(item: RecommendedItem, genreLabels: List<String>): HomeRow.Lead {
        val media = item.media
        val colour = media.coverImage.color?.let { runCatching { Color.parseColor(it) }.getOrNull() }
            ?: requireContext().getColor(R.color.text_soft)
        val facts = buildList {
            authorsLabel(media)?.let { add(HomeRow.Fact(R.string.home_fact_author, it)) }
            volumesLabel(media)?.let { label ->
                val counted = media.status == "FINISHED" && (media.volumes ?: 0) > 0
                add(HomeRow.Fact(if (counted) R.string.home_fact_volumes else R.string.home_fact_status, label))
            }
            genresLabel(media, 3, selectedOrigin)?.let { add(HomeRow.Fact(R.string.home_fact_genre, it)) }
            media.averageScore?.let {
                add(HomeRow.Fact(R.string.home_fact_score, getString(R.string.home_fact_score_value, it)))
            }
        }
        return HomeRow.Lead(
            card = card(media).copy(coverUrl = media.coverImage.extraLarge ?: media.coverImage.large),
            bannerUrl = media.bannerImage?.takeIf { it.isNotBlank() },
            paper = paperOf(colour, TEXT_CONTRAST),
            reason = leadReason(item.reasons, genreLabels),
            facts = facts,
        )
    }

    /** A cover of «Descubrir», with no labels stuck on it, that can be opened. */
    private fun card(media: DiscoverMedia, subtitle: String? = null): UiMangaCard {
        shownMedia[media.id.toString()] = media
        return media.toUiCard(subtitle).copy(secondaryBadge = null)
    }

    private fun lookUp(card: UiMangaCard) {
        val media = shownMedia[card.key] ?: return
        startActivity(
            GlobalSearchActivity.createIntent(requireContext(), media.displayTitle(), altTitles = media.altTitles()),
        )
    }

    private fun MutableList<HomeRow>.addBrowse() {
        val title = when (browseSort) {
            "TRENDING" -> R.string.home_trending
            "NEW" -> R.string.home_new_releases
            "POPULAR" -> if (selectedStatus == "RELEASING") R.string.home_airing else R.string.home_results
            "SCORE" -> R.string.home_top_rated
            else -> R.string.home_results
        }
        add(HomeRow.Title(getString(title), HomeRow.Action.CloseBrowse, HomeRow.Title.Size.BIG))
        add(HomeRow.Origins(selectedOrigin))
        val hidden = container.recommendations.hidden.value
        browseItems.values.filter { it.id !in hidden }.forEach {
            shownMedia[it.id.toString()] = it
            add(HomeRow.Result(it.toUiCard()))
        }
        if (browseItems.isEmpty() && !discoverLoading && discoverError == null) {
            add(HomeRow.Message(getString(R.string.home_browse_empty)))
        }
    }

    private fun showHiddenDialog() {
        val items = container.recommendations.hidden.value.entries.sortedBy { it.value }
        val restore = BooleanArray(items.size)
        Dialogs.builder(requireContext())
            .setTitle(R.string.home_hidden_restore)
            .setMultiChoiceItems(items.map { it.value }.toTypedArray(), restore) { _, which, checked ->
                restore[which] = checked
            }
            .setPositiveButton(R.string.home_hidden_restore_action) { _, _ ->
                items.filterIndexed { i, _ -> restore[i] }.forEach { (id, title) ->
                    HiddenMedia.set(requireContext(), id, title, hide = false)
                }
            }
            .setNegativeButton(R.string.action_cancel, null)
            .show()
    }

    private fun showFiltersDialog() {
        val statuses = linkedMapOf("ALL" to "Todos", "RELEASING" to "En emisión", "FINISHED" to "Finalizado")
        val content = Dialogs.column(requireContext())

        content.addLabel("Estado")
        val statusChips = statuses.map { (key, label) ->
            RadioButton(requireContext(), null, 0, R.style.Chip).apply {
                id = View.generateViewId()
                text = label
                isChecked = key == selectedStatus
            } to key
        }
        content.addView(flowGroup().also { group -> statusChips.forEach { (chip, _) -> group.addChip(chip) } })

        val genres = content.addChoices(getString(R.string.home_genres), DiscoverGenres.genres, selectedGenres)
        val tags = content.addChoices(getString(R.string.home_tags), DiscoverGenres.tags, selectedTags)

        Dialogs.builder(requireContext())
            .setTitle(R.string.home_filters)
            .setView(ScrollView(requireContext()).apply { addView(content) })
            .setPositiveButton("Aplicar") { _, _ ->
                selectedStatus = statusChips.first { (chip, _) -> chip.isChecked }.second
                selectedGenres = genres.checkedKeys()
                selectedTags = tags.checkedKeys()
                loadDiscover()
                if (isBrowsing()) binding.recycler.scrollToPosition(0)
            }
            .setNeutralButton("Limpiar") { _, _ -> closeBrowse() }
            .setNegativeButton(R.string.action_cancel, null)
            .show()
    }

    private fun LinearLayout.addLabel(label: String) {
        val gap = (8 * resources.displayMetrics.density).toInt()
        addView(TextView(context, null, 0, R.style.Text_Label).apply { text = label; setPadding(0, gap * 2, 0, gap) })
    }

    /** The text of its chips lines up with the labels. */
    private fun flowGroup() = FlowGroup(requireContext()).apply {
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            .apply { marginStart = resources.getDimensionPixelSize(R.dimen.gutter_chips) - resources.getDimensionPixelSize(R.dimen.gutter) }
    }

    private fun FlowGroup.addChip(chip: View) =
        addView(chip, ViewGroup.LayoutParams.WRAP_CONTENT, resources.getDimensionPixelSize(R.dimen.chip_height))

    private fun LinearLayout.addChoices(label: String, options: Map<String, String>, selected: Set<String>): Map<String, CheckBox> {
        addLabel(label)
        val group = flowGroup()
        addView(group)
        return options.mapValues { (key, text) ->
            CheckBox(context, null, 0, R.style.Chip).also {
                it.text = text
                it.isChecked = key in selected
                group.addChip(it)
            }
        }
    }

    private fun Map<String, CheckBox>.checkedKeys(): Set<String> = filterValues { it.isChecked }.keys.toSet()

    private fun openCard(card: UiMangaCard, inLibrary: Boolean) {
        if (inLibrary) {
            startActivity(MangaDetailActivity.createIntent(requireContext(), card.key.toInt(), card.title, card.coverUrl))
        } else {
            shownMedia[card.key]?.let(::openPreview)
        }
    }

    private fun openPreview(media: DiscoverMedia) {
        DiscoverPreviewSheet.show(
            fragmentManager = childFragmentManager,
            media = media,
            inLibrary = media in LibraryIndex(library, System.currentTimeMillis() / 1000L),
            onOpenSimilar = ::openPreview,
        )
    }

    private fun toUiCard(manga: MangaCard) = UiMangaCard(
        key = manga.id.toString(),
        title = manga.title,
        coverUrl = container.suwayomiApi.resolveUrl(manga.cover),
        unreadBadge = manga.unreadCount.takeIf { it > 0 }?.toString(),
        subtitle = manga.latestReadChapter?.chapterNumber?.takeIf { it >= 0 }
            ?.let { getString(R.string.home_reached, FormatUtils.chapterNumber(it)) },
    )

    private fun toUiCard(manga: LocalMangaSummary): UiMangaCard {
        // Only the library says which cover is in use; the saved one may not have caught up yet.
        val inLibrary = library.find { it.id == manga.id }
        return UiMangaCard(
            key = manga.id.toString(),
            title = manga.title,
            coverFilePath = manga.coverLocalPath?.takeIf {
                inLibrary == null || CoverStore.isCurrent(it, ownCoverId(inLibrary.meta))
            },
            coverUrl = container.suwayomiApi.resolveUrl(inLibrary?.cover ?: manga.thumbnailUrl),
            unreadBadge = manga.unreadCount.takeIf { it > 0 }?.toString(),
            secondaryBadge = FormatUtils.formatBytes(manga.totalBytes),
        )
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }

    private companion object {
        /** With fewer, «Para ti» falls back to the genres of the library. */
        const val MIN_FOR_YOU = 4
    }
}

/** What Home has shown, so a rotation neither asks for it again nor loses the place. */
internal class HomeModel : ViewModel() {
    /** Null [items] while they are asked for. */
    class GenreShelf(val origin: String, val genres: List<String>, val items: List<DiscoverMedia>?)

    var status = "ALL"
    var genres: Set<String> = emptySet()
    var tags: Set<String> = emptySet()
    var browseSort: String? = null
    var browsePage = 1
    var browseHasNext = false
    val browseItems = LinkedHashMap<Int, DiscoverMedia>()
    var offline = false
    var downloaded: List<LocalMangaSummary> = emptyList()
    var library: List<MangaCard> = emptyList()
    var discover: DiscoverHomeData? = null
    var discoverError: String? = null
    var personal: RecommendationRepository.Personal? = null
    var genreShelf: GenreShelf? = null
    var issue: IssueRepository.Current? = null
}
