package com.lukwn.lectormanga.ui.manga

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.util.TypedValue
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.ConcatAdapter
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.data.covers.ownCoverId
import com.lukwn.lectormanga.data.db.DownloadTaskEntity
import com.lukwn.lectormanga.data.db.LocalChapterEntity
import com.lukwn.lectormanga.data.discover.LibraryIndex
import com.lukwn.lectormanga.data.discover.Recommender
import com.lukwn.lectormanga.data.discover.StoredId
import com.lukwn.lectormanga.data.discover.StoryGroup
import com.lukwn.lectormanga.data.discover.storyOf
import com.lukwn.lectormanga.data.library.BATCH_SIZES
import com.lukwn.lectormanga.data.library.batchSize
import com.lukwn.lectormanga.data.library.hasEnded
import com.lukwn.lectormanga.data.library.isGathering
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.MangaDetail
import com.lukwn.lectormanga.data.network.ServerDownload
import com.lukwn.lectormanga.databinding.ActivityMangaDetailBinding
import com.lukwn.lectormanga.databinding.ItemChapterRowBinding
import com.lukwn.lectormanga.databinding.ItemMangaDetailHeaderBinding
import com.lukwn.lectormanga.ui.author.AuthorActivity
import com.lukwn.lectormanga.ui.browse.GlobalSearchActivity
import com.lukwn.lectormanga.ui.cast.CastSheet
import com.lukwn.lectormanga.ui.common.ChapterLabel
import com.lukwn.lectormanga.ui.common.Dialogs
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.UiMangaCard
import com.lukwn.lectormanga.ui.common.obi
import com.lukwn.lectormanga.ui.common.readable
import com.lukwn.lectormanga.ui.ending.EndingActivity
import com.lukwn.lectormanga.ui.ending.isSeriesFinished
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.common.setUpCoverRow
import com.lukwn.lectormanga.ui.common.toUiCard
import com.lukwn.lectormanga.ui.covers.CoverChange
import com.lukwn.lectormanga.ui.home.DiscoverPreviewSheet
import com.lukwn.lectormanga.ui.home.StoryLink
import com.lukwn.lectormanga.ui.home.StoryRow
import com.lukwn.lectormanga.ui.home.showStory
import com.lukwn.lectormanga.ui.home.storyRows
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MangaDetailActivity : FragmentActivity() {

    private lateinit var binding: ActivityMangaDetailBinding
    private val container get() = (application as LectorMangaApp).container

    private var mangaId: Int = 0
    private var mangaTitle: String = ""
    private var mangaThumbUrl: String? = null
    private val coverChange = CoverChange(this) { binding.notice }
    /** Changes of own covers already on screen. */
    private var seenCovers = 0
    /** Changes of «Juntar capítulos» already on screen. */
    private var seenBatches = 0
    private var detail: MangaDetail? = null
    private var remoteChapters: List<Chapter> = emptyList()
    private var localChaptersMap: Map<Int, LocalChapterEntity> = emptyMap()
    private var taskMap: Map<Int, DownloadTaskEntity> = emptyMap()
    private var pendingDownloadChapters: List<Chapter>? = null
    private var offlineActive = false
    private var onlyLocalFilter = false
    private var chapterQuery = ""
    private var statusMessage: String? = null
    private var initialLoadComplete = false
    private var similarJob: Job? = null
    private var similar: List<DiscoverMedia> = emptyList()
    private var story: List<StoryGroup> = emptyList()
    private var library: LibraryIndex? = null
    /** This manga's entries in the server's queue, by chapter id. */
    private var serverQueue: Map<Int, ServerDownload> = emptyMap()
    /** Changed to ask for the server's queue again. */
    private val serverQueueRequests = MutableStateFlow(0)

    private var renderJob: Job? = null
    private val volumeView = VolumeViewState()
    private lateinit var volumeAdapter: VolumeStripAdapter
    private lateinit var headerAdapter: MangaHeaderAdapter
    private lateinit var chapterAdapter: ChapterListAdapter

    private val folderPickerLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocumentTree(),
    ) { uri ->
        if (uri == null) {
            pendingDownloadChapters = null
            return@registerForActivityResult
        }
        runCatching { container.safStorage.persistTreePermission(uri) }
            .onSuccess { label ->
                Toast.makeText(this, "Carpeta guardada: $label", Toast.LENGTH_SHORT).show()
                val toQueue = pendingDownloadChapters
                pendingDownloadChapters = null
                // The folder may already hold chapters from a previous installation.
                container.libraryImporter.start { result ->
                    val imported = result.getOrNull()?.imported ?: 0
                    if (imported > 0) {
                        Toast.makeText(
                            applicationContext,
                            resources.getQuantityString(R.plurals.import_recovered, imported, imported),
                            Toast.LENGTH_LONG,
                        ).show()
                    }
                    if (!toQueue.isNullOrEmpty() && !isDestroyed) enqueueWithFolderCheck(toQueue)
                }
            }
            .onFailure { err ->
                pendingDownloadChapters = null
                Toast.makeText(this, "No se pudo guardar la carpeta: ${err.readable()}", Toast.LENGTH_LONG).show()
            }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMangaDetailBinding.inflate(layoutInflater)
        setContentView(binding.root)
        WindowInsetsHelper.applyEdgeToEdge(
            activity = this,
            root = binding.root,
            topView = binding.root,
        )

        mangaId = intent.getIntExtra(EXTRA_MANGA_ID, 0)
        mangaTitle = intent.getStringExtra(EXTRA_TITLE).orEmpty()
        mangaThumbUrl = intent.getStringExtra(EXTRA_THUMB_URL)
        seenCovers = container.ownCovers.changes.value
        seenBatches = container.batches.changes.value
        savedInstanceState?.let(volumeView::restore)

        container.newChaptersNotifier.dismiss(mangaId)

        binding.toolbarTitle.text = mangaTitle
        binding.btnBack.setOnClickListener { finish() }
        binding.btnRefresh.setOnClickListener { fetchRemote(force = true) }
        binding.swipeRefresh.setOnRefreshListener { fetchRemote(force = true) }
        binding.btnDownloadMenu.setOnClickListener { showBulkDownloadMenu() }

        headerAdapter = MangaHeaderAdapter(
            initialState = HeaderUiState(
                title = mangaTitle,
                coverModel = mangaThumbUrl,
                newestFirst = container.prefs.mangaNewestFirst,
                hideRead = container.prefs.mangaHideRead,
                onlyLocal = false,
            ),
            onToggleLibrary = { toggleInLibrary() },
            onShowCategories = { showCategoriesDialog() },
            onReadPrimary = { openPrimaryChapter() },
            onOpenSimilar = { card -> similar.find { it.id.toString() == card.key }?.let(::openPreview) },
            onOpenStory = ::openStory,
            onCast = { CastSheet.show(supportFragmentManager, mangaId) },
            onOpenAuthor = { name -> startActivity(AuthorActivity.createIntent(this, mangaId, mangaTitle, name)) },
            onSearchOther = { startActivity(GlobalSearchActivity.createIntent(this, mangaTitle)) },
            onChangeCover = { coverChange.open(mangaId, mangaTitle) },
            onBatch = ::showBatchDialog,
            onSeeEnding = { startActivity(EndingActivity.createIntent(this, mangaId, mangaTitle)) },
            onShowVolumes = { show ->
                volumeView.choice = show
                container.prefs.mangaByVolume = show
                scheduleRenderChapters()
            },
            onToggleSort = {
                container.prefs.mangaNewestFirst = !container.prefs.mangaNewestFirst
                scheduleRenderChapters()
            },
            onToggleHideRead = { checked ->
                container.prefs.mangaHideRead = checked
                scheduleRenderChapters()
            },
            onToggleOnlyLocal = { checked ->
                onlyLocalFilter = checked
                scheduleRenderChapters()
            },
            onFilterQueryChanged = { q ->
                if (chapterQuery != q) {
                    chapterQuery = q
                    scheduleRenderChapters()
                }
            },
        )

        chapterAdapter = ChapterListAdapter(
            onClick = { ch -> startActivity(ReaderActivity.createIntent(this, mangaId, mangaTitle, ch.id)) },
            onLongClick = { ch -> showChapterOptions(ch) },
            onDownloadAction = { ch -> handleChapterDownloadClick(ch) },
        )

        // After a rotation the place in the list comes back only once the whole list has.
        chapterAdapter.stateRestorationPolicy = RecyclerView.Adapter.StateRestorationPolicy.PREVENT

        volumeAdapter = VolumeStripAdapter(
            resolveUrl = container.suwayomiApi::resolveUrl,
            onPick = { key ->
                volumeView.openKey = key
                scheduleRenderChapters()
            },
            onRead = { ch -> startActivity(ReaderActivity.createIntent(this, mangaId, mangaTitle, ch.id)) },
            onMarkRead = ::markRead,
            onDownload = ::enqueueWithFolderCheck,
        )

        binding.rvChapters.layoutManager = LinearLayoutManager(this)
        binding.rvChapters.setHasFixedSize(true)
        binding.rvChapters.itemAnimator = null
        binding.rvChapters.adapter = ConcatAdapter(headerAdapter, volumeAdapter, chapterAdapter)
        // The bar is only its buttons until the headline goes under it.
        binding.rvChapters.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            private val place = Rect()

            override fun onScrolled(recyclerView: RecyclerView, dx: Int, dy: Int) {
                val title = recyclerView.findViewById<View>(R.id.manga_title)
                val gone = title == null || recyclerView.run {
                    place.set(0, 0, 0, title.height)
                    offsetDescendantRectToMyCoords(title, place)
                    place.bottom < binding.topBar.height
                }
                if (gone == (binding.toolbarTitle.visibility == View.VISIBLE)) return
                binding.toolbarTitle.visibility = if (gone) View.VISIBLE else View.INVISIBLE
                binding.topBar.setBackgroundColor(if (gone) getColor(R.color.bg_app) else Color.TRANSPARENT)
            }
        })

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch {
                    container.db.localLibraryDao().observeChaptersForManga(mangaId).collect { list ->
                        localChaptersMap = list.associateBy { it.id }
                        scheduleRenderChapters()
                    }
                }
                launch {
                    container.db.downloadDao().observeForManga(mangaId).collect { list ->
                        taskMap = list.associateBy { it.chapterId }
                        scheduleRenderChapters()
                    }
                }
            }
        }

        lifecycleScope.launch {
            // Asks again on every start, and there is never more than one of these running.
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                serverQueueRequests.collectLatest { followServerQueue() }
            }
        }

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                container.recommendations.hidden.collect { renderSimilar() }
            }
        }

        lifecycleScope.launch {
            // On coming back, and also when undoing finishes writing with the page in front.
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                container.ownCovers.changes.collect { covers ->
                    if (!initialLoadComplete || covers == seenCovers || !isOnline()) return@collect
                    val manga = runCatching { container.suwayomiApi.manga(mangaId) }.getOrNull() ?: return@collect
                    seenCovers = covers
                    bindDetail(manga)
                }
            }
        }

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                container.batches.changes.collect { batches ->
                    if (!initialLoadComplete || batches == seenBatches || !isOnline()) return@collect
                    val manga = runCatching { container.suwayomiApi.manga(mangaId) }.getOrNull() ?: return@collect
                    seenBatches = batches
                    bindDetail(manga)
                }
            }
        }

        loadCacheFirst()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        volumeView.save(outState)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // Reused when coming from the closing page of another manga: it has to be opened anew.
        if (intent.getIntExtra(EXTRA_MANGA_ID, 0) == mangaId) return
        finish()
        startActivity(intent.setFlags(0))
    }

    override fun onResume() {
        super.onResume()
        // The connection may be back.
        if (initialLoadComplete && offlineActive && !container.prefs.offlineMode) loadCacheFirst()
        // Refresh Suwayomi cached chapters quickly after returning from the reader (no source re-scrape).
        if (initialLoadComplete && !offlineActive && !container.prefs.offlineMode) {
            lifecycleScope.launch {
                val refreshed = runCatching { container.progress.chapters(mangaId) }.getOrNull()
                if (refreshed != null) {
                    remoteChapters = refreshed
                    scheduleRenderChapters()
                }
                // What has been read changes how many are gathered.
                if (detail?.let { batchSize(it.meta) > 0 } == true) {
                    runCatching { container.suwayomiApi.manga(mangaId) }.onSuccess(::bindDetail)
                }
            }
        }
    }

    private fun loadCacheFirst() {
        lifecycleScope.launch {
            val localManga = container.db.localLibraryDao().getManga(mangaId)
            if (localManga != null) {
                mangaTitle = localManga.title
                binding.toolbarTitle.text = localManga.title
                val coverFile = localManga.coverLocalPath?.let { File(it) }?.takeIf { it.exists() }
                headerAdapter.updateState {
                    it.copy(
                        title = localManga.title,
                        author = localManga.author.orEmpty(),
                        meta = listOfNotNull(FormatUtils.mangaStatus(localManga.status), localManga.sourceName).joinToString(" · "),
                        description = FormatUtils.stripHtml(localManga.description),
                        coverModel = coverFile ?: it.coverModel,
                    )
                }
            }

            if (container.prefs.offlineMode) {
                offlineActive = true
                initialLoadComplete = true
                headerAdapter.updateState { it.copy(offlineVisible = true) }
                scheduleRenderChapters()
                return@launch
            }

            try {
                val (cached, cachedChapters) = coroutineScope {
                    val mDeferred = async { container.suwayomiApi.manga(mangaId) }
                    val cDeferred = async { container.progress.chapters(mangaId) }
                    mDeferred.await() to cDeferred.await()
                }
                offlineActive = false
                initialLoadComplete = true
                headerAdapter.updateState { it.copy(offlineVisible = false) }
                remoteChapters = cachedChapters
                bindDetail(cached)

                val stale = (System.currentTimeMillis() / 1000L) - (cached.chaptersLastFetchedAt?.toLongOrNull() ?: 0L) > 86_400L
                if (!cached.initialized || cachedChapters.isEmpty()) {
                    fetchRemote(force = false)
                } else {
                    scheduleRenderChapters()
                    if (stale) fetchRemote(force = false, silent = true)
                }
                askServerQueue()
            } catch (_: Throwable) {
                offlineActive = true
                initialLoadComplete = true
                headerAdapter.updateState { it.copy(offlineVisible = true) }
                scheduleRenderChapters()
            }
        }
    }

    private fun fetchRemote(force: Boolean, silent: Boolean = false) {
        if (container.prefs.offlineMode && !force) {
            binding.swipeRefresh.isRefreshing = false
            return
        }
        if (!silent) {
            statusMessage = getString(R.string.manga_fetching_chapters)
            headerAdapter.updateState { it.copy(statusText = statusMessage) }
        }
        lifecycleScope.launch {
            runCatching {
                val res = container.suwayomiApi.fetchMangaAndChapters(mangaId, fetchManga = true, fetchChapters = true)
                res.copy(chapters = container.progress.reconcile(mangaId, res.chapters))
            }.onSuccess { res ->
                offlineActive = false
                statusMessage = null
                headerAdapter.updateState { it.copy(offlineVisible = false, statusText = null) }
                bindDetail(res.manga)
                remoteChapters = res.chapters
                scheduleRenderChapters()
                askServerQueue()
            }.onFailure { err ->
                if (!silent) {
                    statusMessage = "No se pudo actualizar: ${err.readable()}"
                    headerAdapter.updateState { it.copy(statusText = statusMessage) }
                }
            }
            binding.swipeRefresh.isRefreshing = false
        }
    }

    private fun isOnline(): Boolean = !offlineActive && !container.prefs.offlineMode

    private fun askServerQueue() {
        serverQueueRequests.value++
    }

    /** Asks for the server's queue, and keeps asking while chapters of this manga are in it. */
    private suspend fun followServerQueue() {
        var failures = 0
        // Nothing to ask before the page has loaded, which asks again itself.
        while (initialLoadComplete && isOnline() && container.prefs.canDownloadOnServer) {
            try {
                val queue = container.suwayomiApi.serverDownloads()
                    .filter { it.chapter.mangaId == mangaId }
                    .associateBy { it.chapter.id }
                // Before keeping the queue: if this fails, the next round notices the change again.
                if (hasLeftQueue(serverQueue, queue)) remoteChapters = container.progress.chapters(mangaId)
                serverQueue = queue
                failures = 0
                scheduleRenderChapters()
                if (!keepPolling(queue)) return
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                if (++failures >= MAX_POLL_FAILURES) return
            }
            delay(POLL_MS)
        }
    }

    /** Extras: if it is not on AniList or something fails, they are not shown. */
    private fun loadSimilar(m: MangaDetail) {
        if (similarJob != null) return
        // The story is only told of what is owned or already matched, as on the web.
        val nowSeconds = System.currentTimeMillis() / 1000L
        val tellsStory = m.inLibrary || Recommender.storedId(m.meta, nowSeconds) is StoredId.Found
        similarJob = lifecycleScope.launch {
            val found = runCatching { container.recommendations.relatedTo(m.id, m.title, m.meta) }.getOrNull()
                ?: return@launch
            if (found.recommendations.isEmpty() && (!tellsStory || found.relations.isEmpty())) return@launch
            library = runCatching { container.suwayomiApi.libraryMangas() }.getOrNull()
                ?.let { LibraryIndex(it, nowSeconds) }
            similar = found.recommendations
            if (tellsStory) story = storyOf(found.relations) { library?.contains(it) == true }
            renderSimilar()
            renderStory()
        }
    }

    private fun renderStory() {
        val rows = storyRows(story, library)
        if (rows.isEmpty()) return
        val list = binding.rvChapters
        val header = list.layoutManager?.findViewByPosition(0) as? ViewGroup
        val block = header?.findViewById<View>(R.id.story)
        // Rows that arrive above what is on screen must not push it down.
        val above = header != null && block != null && list.canScrollVertically(-1) &&
            Rect().also { header.offsetDescendantRectToMyCoords(block, it) }.top + header.top < binding.topBar.height
        if (above) {
            val before = header!!.height
            header.addOnLayoutChangeListener(object : View.OnLayoutChangeListener {
                override fun onLayoutChange(v: View, l: Int, t: Int, r: Int, b: Int, ol: Int, ot: Int, or: Int, ob: Int) {
                    if (b - t == before) return
                    v.removeOnLayoutChangeListener(this)
                    list.post { list.scrollBy(0, b - t - before) }
                }
            })
        }
        headerAdapter.updateState { it.copy(story = rows) }
    }

    private fun openStory(link: StoryLink) {
        val owned = link.manga
        if (owned == null) openPreview(link.media) else startActivity(createIntent(this, owned.id, owned.title))
    }

    private fun renderSimilar() {
        val hidden = container.recommendations.hidden.value
        val cards = similar.filter { it.id !in hidden }.map { media ->
            media.toUiCard(subtitle = getString(R.string.manga_in_library).takeIf { library?.contains(media) == true })
        }
        headerAdapter.updateState { it.copy(similar = cards) }
    }

    private fun openPreview(media: DiscoverMedia) {
        DiscoverPreviewSheet.show(
            fragmentManager = supportFragmentManager,
            media = media,
            inLibrary = library?.contains(media) == true,
            onOpenSimilar = ::openPreview,
        )
    }

    private fun bindDetail(m: MangaDetail) {
        loadSimilar(m)
        detail = m
        mangaTitle = m.title
        mangaThumbUrl = container.suwayomiApi.resolveUrl(m.cover)
        val store = container.covers
        container.appScope.launch { store.sync(m.id, m.thumbnailUrl, ownCoverId(m.meta)) }
        binding.toolbarTitle.text = m.title
        val batch = batchSize(m.meta)
        headerAdapter.updateState {
            it.copy(
                title = m.title,
                author = m.author.orEmpty(),
                meta = listOfNotNull(FormatUtils.mangaStatus(m.status), m.source?.displayName).joinToString(" · "),
                description = FormatUtils.stripHtml(m.description),
                coverModel = mangaThumbUrl ?: it.coverModel,
                inLibrary = m.inLibrary,
                canBatch = batch > 0 || !hasEnded(m.status),
                batchFact = when {
                    batch == 0 -> null
                    isGathering(m) -> getString(R.string.manga_batch_gathering, m.unreadCount, batch)
                    else -> getString(R.string.manga_batch_every, batch, batch)
                },
            )
        }
        updateEndingLink()
        loadVolumes(m)
    }

    /** An extra: without them the page stays as it is. */
    private fun loadVolumes(m: MangaDetail) {
        if (volumeView.requested || !isOnline()) return
        volumeView.requested = true
        if (isVertical(m.genre)) {
            volumeView.settled = true
            return
        }
        lifecycleScope.launch {
            try {
                volumeView.volumes = container.ownCovers.volumes(m.id, m.title, m.meta)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // No volumes, then.
            }
            volumeView.settled = true
            scheduleRenderChapters()
        }
    }

    private fun currentChapterListSnapshot(
        remote: List<Chapter>,
        locals: Map<Int, LocalChapterEntity>,
    ): List<Chapter> {
        return if (remote.isNotEmpty()) {
            remote
        } else {
            locals.values.map {
                Chapter(
                    id = it.id,
                    mangaId = it.mangaId,
                    name = it.name,
                    chapterNumber = it.chapterNumber,
                    sourceOrder = it.sourceOrder,
                    scanlator = it.scanlator,
                    uploadDate = it.uploadDateMs.toString(),
                    isRead = it.isRead,
                    isBookmarked = it.isBookmarked,
                    isDownloaded = false,
                    lastPageRead = it.lastPageRead,
                    pageCount = it.pageCount,
                )
            }
        }
    }

    private fun updateEndingLink() {
        val show = isOnline() && isSeriesFinished(detail?.status, remoteChapters)
        headerAdapter.updateState { it.copy(showEnding = show) }
    }

    private fun scheduleRenderChapters() {
        updateEndingLink()
        val remoteSnap = remoteChapters
        val localsSnap = localChaptersMap
        val tasksSnap = taskMap
        val serverSnap = serverQueue
        val hideRead = container.prefs.mangaHideRead
        val newest = container.prefs.mangaNewestFirst
        val onlyLocal = onlyLocalFilter
        val normalizedQuery = FormatUtils.normalizeForSearch(chapterQuery)
        val currentStatus = statusMessage

        val volumesSnap = volumeView.volumes
        val vertical = detail?.genre?.let(::isVertical) == true
        val loaded = initialLoadComplete

        fun isReadHere(ch: Chapter): Boolean = localsSnap[ch.id]?.isRead == true || ch.isRead
        fun lastPageHere(ch: Chapter): Int = maxOf(ch.lastPageRead, localsSnap[ch.id]?.lastPageRead ?: 0)

        renderJob?.cancel()
        renderJob = lifecycleScope.launch {
            val (base, groups) = withContext(Dispatchers.Default) {
                val all = currentChapterListSnapshot(remoteSnap, localsSnap)
                all to if (vertical) null else groupByVolume(volumesSnap, all, ::isReadHere)
            }
            // Before the page has loaded there may be only what is on the device: too soon to decide.
            val byVolume = loaded && base.isNotEmpty() && volumeView.showsVolumes(
                preferred = container.prefs.mangaByVolume,
                available = groups != null,
                scrolled = binding.rvChapters.canScrollVertically(-1),
            )
            val open = if (byVolume && groups != null) {
                val next = base.filterNot(::isReadHere).minByOrNull { it.sourceOrder }
                volumeView.openGroup(groups, next?.id, final = volumeView.settled || !isOnline())
            } else {
                null
            }
            val computed = withContext(Dispatchers.Default) {
                var readCount = 0
                var firstUnread: Chapter? = null
                var lowestUnreadOrder = Int.MAX_VALUE

                for (ch in base) {
                    val local = localsSnap[ch.id]
                    val isRead = local?.isRead == true || ch.isRead
                    if (isRead) {
                        readCount++
                    } else if (ch.sourceOrder < lowestUnreadOrder) {
                        lowestUnreadOrder = ch.sourceOrder
                        firstUnread = ch
                    }
                }

                val nextId = firstUnread?.id
                // A volume is shown whole and in reading order: no filter or order applies to it.
                val filtered = open?.chapters ?: base.filter { ch ->
                    val local = localsSnap[ch.id]
                    val isRead = local?.isRead == true || ch.isRead
                    if (hideRead && isRead) return@filter false
                    if (onlyLocal && local == null) return@filter false
                    if (normalizedQuery.isNotEmpty()) {
                        val hay = FormatUtils.normalizeForSearch(ch.name)
                        if (!hay.contains(normalizedQuery)) return@filter false
                    }
                    true
                }

                val sorted = if (open != null) {
                    filtered
                } else if (newest) {
                    filtered.sortedByDescending { it.sourceOrder }
                } else {
                    filtered.sortedBy { it.sourceOrder }
                }

                val rows = sorted.map { ch ->
                    val local = localsSnap[ch.id]
                    val task = tasksSnap[ch.id]
                    val isRead = local?.isRead == true || ch.isRead
                    val lastPg = maxOf(ch.lastPageRead, local?.lastPageRead ?: 0)
                    val number = ChapterLabel.number(ch.chapterNumber)
                    val date = FormatUtils.formatUploadDateMs(ch.uploadDate?.toLongOrNull() ?: 0L)
                    // Most are called just «Chapter 12»: what tells them apart then is the date.
                    val title = ChapterLabel.title(ch.name, ch.chapterNumber)
                    val metaParts = ArrayList<String>(4)
                    if (title.isNotEmpty() && date.isNotEmpty()) metaParts.add(date)
                    ch.scanlator?.takeIf { it.isNotBlank() }?.let { metaParts.add(it) }
                    if (!isRead && lastPg > 0) metaParts.add("Pág. ${lastPg + 1}")
                    serverMark(serverSnap[ch.id], ch.isDownloaded)?.let { metaParts.add(serverText(it)) }
                    if (local != null) metaParts.add("CBZ · ${FormatUtils.formatBytes(local.cbzSizeBytes)}")

                    val dlState = when {
                        task != null && task.status == DownloadTaskEntity.STATUS_DOWNLOADING -> ChapterDownloadState.DOWNLOADING
                        task != null && task.status == DownloadTaskEntity.STATUS_QUEUED -> ChapterDownloadState.QUEUED
                        task != null && task.status == DownloadTaskEntity.STATUS_FAILED -> ChapterDownloadState.FAILED
                        local != null -> ChapterDownloadState.DOWNLOADED
                        else -> ChapterDownloadState.NONE
                    }
                    val pct = if (dlState == ChapterDownloadState.DOWNLOADING && task != null && task.totalPages > 0) {
                        ((task.downloadedPages * 100) / task.totalPages).coerceIn(0, 100)
                    } else {
                        -1
                    }

                    ChapterRowUi(
                        chapter = ch,
                        number = number,
                        title = title.ifEmpty { date }.ifEmpty { ch.name },
                        metaText = metaParts.joinToString(" · "),
                        isRead = isRead,
                        isNext = ch.id == nextId,
                        downloadState = dlState,
                        downloadPercent = pct,
                    )
                }

                val panel = if (open != null && groups != null) {
                    volumePanel(groups, open, volumesSnap, ::isReadHere, ::lastPageHere) { ch ->
                        val status = tasksSnap[ch.id]?.status
                        localsSnap[ch.id] == null && status != DownloadTaskEntity.STATUS_QUEUED &&
                            status != DownloadTaskEntity.STATUS_DOWNLOADING
                    }
                } else {
                    null
                }

                ComputedChapters(
                    panel = panel,
                    totalCount = base.size,
                    readCount = readCount,
                    firstUnread = firstUnread,
                    rows = rows,
                )
            }

            val countLabel = if (computed.totalCount > 0) {
                resources.getQuantityString(
                    R.plurals.manga_chapters_count, computed.totalCount, computed.totalCount, computed.readCount,
                )
            } else {
                ""
            }
            val readLabel = when {
                computed.totalCount == 0 -> getString(R.string.manga_start_reading)
                computed.firstUnread != null && (
                    computed.readCount > 0 || computed.firstUnread.lastPageRead > 0 ||
                        (localsSnap[computed.firstUnread.id]?.lastPageRead ?: 0) > 0
                    ) ->
                    computed.firstUnread.let {
                        getString(R.string.manga_continue_reading, ChapterLabel.reference(it.name, it.chapterNumber))
                    }
                computed.firstUnread != null -> getString(R.string.manga_start_reading)
                else -> getString(R.string.manga_reread)
            }
            val effectiveStatus = when {
                currentStatus != null -> currentStatus
                computed.rows.isEmpty() && computed.totalCount == 0 ->
                    getString(if (offlineActive) R.string.manga_no_chapters_offline else R.string.manga_no_chapters)
                computed.rows.isEmpty() -> "No hay capítulos que coincidan con el filtro."
                else -> null
            }

            headerAdapter.updateState {
                it.copy(
                    chaptersCountText = countLabel,
                    readButtonEnabled = computed.totalCount > 0,
                    readButtonText = readLabel,
                    newestFirst = newest,
                    hideRead = hideRead,
                    onlyLocal = onlyLocal,
                    hasVolumes = groups != null,
                    byVolume = byVolume,
                    showFilterInput = !byVolume && (computed.totalCount >= 25 || normalizedQuery.isNotEmpty()),
                    statusText = effectiveStatus,
                )
            }
            volumeAdapter.submit(computed.panel)
            chapterAdapter.submitList(computed.rows) {
                if (loaded) chapterAdapter.stateRestorationPolicy = RecyclerView.Adapter.StateRestorationPolicy.ALLOW
            }
        }
    }

    private fun serverText(mark: ServerMark): String = when (mark) {
        ServerMark.Downloaded -> getString(R.string.manga_server_downloaded)
        ServerMark.Queued -> getString(R.string.manga_server_queued)
        is ServerMark.Downloading -> getString(R.string.manga_server_progress, mark.percent)
        ServerMark.Failed -> getString(R.string.manga_server_error)
    }

    private fun openPrimaryChapter() {
        val base = currentChapterListSnapshot(remoteChapters, localChaptersMap).sortedBy { it.sourceOrder }
        val target = base.firstOrNull { !(localChaptersMap[it.id]?.isRead == true || it.isRead) }
            ?: base.firstOrNull()
            ?: return
        startActivity(ReaderActivity.createIntent(this, mangaId, mangaTitle, target.id))
    }

    private fun toggleInLibrary() {
        val d = detail ?: return
        lifecycleScope.launch {
            runCatching { container.suwayomiApi.setMangaInLibrary(d.id, !d.inLibrary) }
                .onSuccess { inLib ->
                    detail = d.copy(inLibrary = inLib)
                    headerAdapter.updateState { it.copy(inLibrary = inLib) }
                }
        }
    }

    private fun showCategoriesDialog() {
        val d = detail ?: return
        lifecycleScope.launch {
            val allCats = runCatching { container.suwayomiApi.categories() }.getOrNull()
                ?.filter { it.id != 0 }
                .orEmpty()
            if (allCats.isEmpty()) {
                Toast.makeText(this@MangaDetailActivity, "No hay categorías creadas", Toast.LENGTH_SHORT).show()
                return@launch
            }
            val currentIds = d.categories.nodes.map { it.id }.toSet()
            val names = allCats.map { it.name }.toTypedArray()
            val checked = BooleanArray(allCats.size) { allCats[it].id in currentIds }

            Dialogs.builder(this@MangaDetailActivity)
                .setTitle(R.string.manga_categories)
                .setMultiChoiceItems(names, checked) { _, which, isChecked -> checked[which] = isChecked }
                .setPositiveButton(R.string.action_save) { _, _ ->
                    val newIds = allCats.filterIndexed { idx, _ -> checked[idx] }.map { it.id }.toSet()
                    val addIds = (newIds - currentIds).toList()
                    val removeIds = (currentIds - newIds).toList()
                    lifecycleScope.launch {
                        runCatching { container.suwayomiApi.updateMangaCategories(d.id, addIds, removeIds) }
                            .onSuccess {
                                runCatching { container.suwayomiApi.manga(d.id) }.onSuccess { bindDetail(it) }
                            }
                    }
                }
                .setNegativeButton(R.string.action_cancel, null)
                .show()
        }
    }

    private fun showBatchDialog() {
        val current = batchSize(detail?.meta ?: return)
        val content = Dialogs.column(this)
        val minHeight = (48 * resources.displayMetrics.density).toInt()
        fun text(id: Int) = TextView(this, null, 0, R.style.Text).apply {
            setText(id)
            setTextColor(getColor(R.color.text_muted))
        }
        content.addView(text(R.string.manga_batch_info))
        val choices = RadioGroup(this)
        (listOf(0) + BATCH_SIZES).forEach { size ->
            val choice = RadioButton(this).apply {
                id = View.generateViewId()
                tag = size
                text = if (size == 0) getString(R.string.manga_batch_off) else size.toString()
                minimumHeight = minHeight
            }
            choices.addView(choice, RadioGroup.LayoutParams.MATCH_PARENT, RadioGroup.LayoutParams.WRAP_CONTENT)
            if (size == current) choices.check(choice.id)
        }
        content.addView(choices)
        val widens = text(R.string.manga_batch_widens).apply { visibility = View.GONE }
        content.addView(widens)
        lifecycleScope.launch {
            // Only a notice: saving asks again, and says what fails.
            val exclusions = runCatching { container.suwayomiApi.updateExclusions() }.getOrNull()
            if (exclusions?.any == true) widens.visibility = View.VISIBLE
        }
        Dialogs.builder(this)
            .setTitle(R.string.manga_batch)
            .setView(ScrollView(this).apply { addView(content) })
            .setPositiveButton(R.string.action_save) { _, _ ->
                val size = choices.findViewById<View>(choices.checkedRadioButtonId)?.tag as? Int
                if (size != null) setBatch(size)
            }
            .setNegativeButton(R.string.action_cancel, null)
            .show()
    }

    private fun setBatch(size: Int) {
        val batches = container.batches
        // Outside the screen: leaving it must not stop between the server's setting and the manga's.
        val request = container.appScope.async { runCatching { batches.set(mangaId, size) }.exceptionOrNull() }
        lifecycleScope.launch {
            val error = request.await() ?: return@launch
            Toast.makeText(
                this@MangaDetailActivity,
                getString(R.string.manga_batch_failed, error.readable()),
                Toast.LENGTH_LONG,
            ).show()
        }
    }

    private fun handleChapterDownloadClick(ch: Chapter) {
        val local = localChaptersMap[ch.id]
        val task = taskMap[ch.id]
        when {
            local != null -> {
                Dialogs.builder(this)
                    .setTitle(ch.name)
                    .setMessage("Descargado en .cbz (${FormatUtils.formatBytes(local.cbzSizeBytes)})")
                    .setPositiveButton("Leer") { _, _ ->
                        startActivity(ReaderActivity.createIntent(this, mangaId, mangaTitle, ch.id))
                    }
                    .setNegativeButton("Borrar local") { _, _ ->
                        lifecycleScope.launch { container.downloadManager.deleteLocalChapter(ch.id) }
                    }
                    .show()
            }
            task != null && (task.status == DownloadTaskEntity.STATUS_QUEUED || task.status == DownloadTaskEntity.STATUS_DOWNLOADING) -> {
                lifecycleScope.launch { container.downloadManager.cancelChapter(ch.id) }
            }
            else -> enqueueWithFolderCheck(listOf(ch))
        }
    }

    /** Without the server, its chapter list or the permission, nothing can be asked of it. */
    private fun canUseServer(): Boolean =
        isOnline() && remoteChapters.isNotEmpty() && container.prefs.canDownloadOnServer

    private fun showActions(title: CharSequence, actions: List<Pair<String, () -> Unit>>) {
        Dialogs.builder(this)
            .setTitle(title)
            .setItems(actions.map { it.first }.toTypedArray()) { _, which -> actions[which].second() }
            .show()
    }

    /** The bulk choices of what to download, the same for the device and the server. */
    private fun downloadChoices(download: (List<Chapter>) -> Unit): List<Pair<String, () -> Unit>> {
        fun all() = currentChapterListSnapshot(remoteChapters, localChaptersMap).sortedBy { it.sourceOrder }
        fun unread() = all().filter { !(localChaptersMap[it.id]?.isRead == true || it.isRead) }
        return listOf(
            getString(R.string.manga_download_unread) to { download(unread()) },
            getString(R.string.manga_download_next_5) to { download(unread().take(5)) },
            getString(R.string.manga_download_next_10) to { download(unread().take(10)) },
            getString(R.string.manga_download_all) to { download(all()) },
        )
    }

    private fun showBulkDownloadMenu() {
        val actions = downloadChoices(::enqueueWithFolderCheck).toMutableList()
        actions += getString(R.string.manga_delete_local) to ::deleteLocalDownloads
        if (canUseServer()) {
            actions += getString(R.string.manga_server_menu) to {
                showActions(getString(R.string.manga_server_download), downloadChoices(::downloadOnServer))
            }
        }
        showActions(getString(R.string.manga_download_menu), actions)
    }

    private fun deleteLocalDownloads() {
        lifecycleScope.launch {
            container.downloadManager.deleteLocalManga(mangaId)
            Toast.makeText(this@MangaDetailActivity, "Descargas locales borradas", Toast.LENGTH_SHORT).show()
        }
    }

    private fun downloadOnServer(chapters: List<Chapter>) {
        val ids = chaptersToAskFor(chapters, serverQueue).map { it.id }
        if (ids.isEmpty()) {
            toastNothingToDownload()
            return
        }
        lifecycleScope.launch {
            val request = requestServerDownload(container.suwayomiApi, ids) { container.progress.chapters(mangaId) }
            request.chapters?.let { remoteChapters = it }
            val message = if (request.accepted > 0) {
                resources.getQuantityString(R.plurals.manga_server_queued_count, request.accepted, request.accepted)
            } else {
                getString(R.string.manga_server_failed, request.error?.readable().orEmpty())
            }
            Toast.makeText(this@MangaDetailActivity, message, Toast.LENGTH_SHORT).show()
            scheduleRenderChapters()
            askServerQueue()
        }
    }

    private fun cancelOnServer(chapterId: Int) {
        lifecycleScope.launch {
            val cancelled = runCatching { container.suwayomiApi.dequeueServerDownloads(listOf(chapterId)) }.isSuccess ||
                // It may have been done although the answer did not arrive.
                runCatching { container.suwayomiApi.serverDownloads() }.getOrNull()
                    ?.none { it.chapter.id == chapterId } == true
            if (!cancelled) {
                Toast.makeText(this@MangaDetailActivity, R.string.manga_server_cancel_failed, Toast.LENGTH_SHORT).show()
            }
            askServerQueue()
        }
    }

    private fun toastNothingToDownload() {
        Toast.makeText(this, "No hay capítulos pendientes para descargar", Toast.LENGTH_SHORT).show()
    }

    private fun enqueueWithFolderCheck(chapters: List<Chapter>) {
        if (chapters.isEmpty()) {
            toastNothingToDownload()
            return
        }
        if (!container.safStorage.hasValidDownloadFolder()) {
            pendingDownloadChapters = chapters
            Dialogs.builder(this)
                .setTitle(R.string.downloads_prompt_title)
                .setMessage(R.string.downloads_prompt_message)
                .setPositiveButton(R.string.downloads_folder_pick) { _, _ ->
                    folderPickerLauncher.launch(null)
                }
                .setNegativeButton(R.string.action_cancel) { _, _ -> pendingDownloadChapters = null }
                .show()
            return
        }
        lifecycleScope.launch {
            val added = container.downloadManager.enqueueChapters(
                mangaId = mangaId,
                mangaTitle = mangaTitle,
                // What is kept with the download is the source's cover, never an own one.
                mangaThumbnailUrl = detail?.thumbnailUrl ?: mangaThumbUrl?.takeUnless { "/api/clips/" in it },
                chapters = chapters,
            )
            if (added == 0) {
                toastNothingToDownload()
                return@launch
            }
            val waiting = container.prefs.downloadWifiOnly && container.downloadNetwork.isMetered()
            val message = if (waiting) R.plurals.manga_device_waiting_wifi else R.plurals.manga_device_queued
            Toast.makeText(
                this@MangaDetailActivity,
                resources.getQuantityString(message, added, added),
                Toast.LENGTH_SHORT,
            ).show()
        }
    }

    private fun showChapterOptions(ch: Chapter) {
        val isRead = localChaptersMap[ch.id]?.isRead == true || ch.isRead
        val actions = mutableListOf<Pair<String, () -> Unit>>(
            (if (isRead) "Marcar como no leído" else "Marcar como leído") to { setRead(ch, !isRead) },
            "Marcar anteriores como leídos" to { markPreviousRead(ch) },
        )
        if (isOnline() && remoteChapters.isNotEmpty()) {
            val label = if (ch.isBookmarked) "Quitar marcador" else "Añadir marcador"
            actions += label to { setBookmark(ch, !ch.isBookmarked) }
        }
        if (canUseServer()) {
            val download = serverQueue[ch.id]
            if (download?.isActive == true) {
                actions += getString(R.string.manga_server_cancel) to { cancelOnServer(ch.id) }
            } else if (chaptersToAskFor(listOf(ch), serverQueue).isNotEmpty()) {
                val label = if (download?.state == "ERROR") R.string.manga_server_retry else R.string.manga_server_download
                actions += getString(label) to { downloadOnServer(listOf(ch)) }
            }
        }
        showActions(ch.name, actions)
    }

    private fun setRead(ch: Chapter, isRead: Boolean) {
        lifecycleScope.launch {
            // Optimistic in-memory update so UI reacts instantly without re-scraping the source.
            remoteChapters = remoteChapters.map {
                if (it.id == ch.id) it.copy(isRead = isRead, lastPageRead = if (!isRead) 0 else it.lastPageRead) else it
            }
            scheduleRenderChapters()
            container.progress.setRead(mangaId, listOf(ch), isRead)
        }
    }

    private fun markRead(chapters: List<Chapter>) {
        lifecycleScope.launch {
            val ids = chapters.map { it.id }.toSet()
            remoteChapters = remoteChapters.map { if (it.id in ids) it.copy(isRead = true) else it }
            scheduleRenderChapters()
            container.progress.setRead(mangaId, chapters, isRead = true)
        }
    }

    private fun setBookmark(ch: Chapter, bookmarked: Boolean) {
        fun show(value: Boolean) {
            remoteChapters = remoteChapters.map { if (it.id == ch.id) it.copy(isBookmarked = value) else it }
            scheduleRenderChapters()
        }
        show(bookmarked)
        val api = container.suwayomiApi
        val library = container.db.localLibraryDao()
        // Outside the screen: leaving it must not leave the download unprotected.
        val request = container.appScope.async {
            runCatching {
                // The download first: a bookmarked one is not deleted by reading.
                library.setBookmarked(ch.id, bookmarked)
                try {
                    api.updateChapters(listOf(ch.id), isBookmarked = bookmarked)
                } catch (e: Exception) {
                    library.setBookmarked(ch.id, !bookmarked)
                    throw e
                }
            }.exceptionOrNull()
        }
        lifecycleScope.launch {
            val error = request.await() ?: return@launch
            show(!bookmarked)
            Toast.makeText(
                this@MangaDetailActivity,
                getString(R.string.bookmarks_failed, error.readable()),
                Toast.LENGTH_SHORT,
            ).show()
        }
    }

    private fun markPreviousRead(ch: Chapter) {
        // Only the unread ones: the rest have nothing to sync.
        markRead(
            currentChapterListSnapshot(remoteChapters, localChaptersMap)
                .filter { it.sourceOrder <= ch.sourceOrder && !it.isRead },
        )
    }

    private enum class ChapterDownloadState {
        NONE,
        QUEUED,
        DOWNLOADING,
        DOWNLOADED,
        FAILED,
    }

    private data class ChapterRowUi(
        val chapter: Chapter,
        /** Printed large, apart from the title; null when the source does not number it. */
        val number: String?,
        val title: String,
        val metaText: String,
        val isRead: Boolean,
        val isNext: Boolean,
        val downloadState: ChapterDownloadState,
        val downloadPercent: Int,
    )

    private data class ComputedChapters(
        val totalCount: Int,
        val readCount: Int,
        val firstUnread: Chapter?,
        val rows: List<ChapterRowUi>,
        val panel: VolumePanel?,
    )

    private data class HeaderUiState(
        val showEnding: Boolean = false,
        val title: String = "",
        val author: String = "",
        val meta: String = "",
        val description: String = "",
        val coverModel: Any? = null,
        val inLibrary: Boolean = false,
        val canBatch: Boolean = false,
        /** «Juntar capítulos», while the manga is in the library and has it on. */
        val batchFact: String? = null,
        val offlineVisible: Boolean = false,
        val chaptersCountText: String = "",
        val readButtonEnabled: Boolean = false,
        val readButtonText: String = "",
        val newestFirst: Boolean = true,
        val hideRead: Boolean = false,
        val onlyLocal: Boolean = false,
        val hasVolumes: Boolean = false,
        val byVolume: Boolean = false,
        val showFilterInput: Boolean = false,
        val statusText: String? = null,
        val similar: List<UiMangaCard> = emptyList(),
        val story: List<StoryRow> = emptyList(),
    )

    private class MangaHeaderAdapter(
        initialState: HeaderUiState,
        private val onToggleLibrary: () -> Unit,
        private val onShowCategories: () -> Unit,
        private val onReadPrimary: () -> Unit,
        private val onOpenSimilar: (UiMangaCard) -> Unit,
        private val onOpenStory: (StoryLink) -> Unit,
        private val onCast: () -> Unit,
        private val onOpenAuthor: (String) -> Unit,
        private val onSearchOther: () -> Unit,
        private val onChangeCover: () -> Unit,
        private val onBatch: () -> Unit,
        private val onSeeEnding: () -> Unit,
        private val onShowVolumes: (Boolean) -> Unit,
        private val onToggleSort: () -> Unit,
        private val onToggleHideRead: (Boolean) -> Unit,
        private val onToggleOnlyLocal: (Boolean) -> Unit,
        private val onFilterQueryChanged: (String) -> Unit,
    ) : RecyclerView.Adapter<MangaHeaderAdapter.HeaderVH>() {

        private var state: HeaderUiState = initialState
        private var boundHolder: HeaderVH? = null
        private var descriptionExpanded = false

        fun updateState(transform: (HeaderUiState) -> HeaderUiState) {
            val next = transform(state)
            if (next == state) return
            state = next
            boundHolder?.bind(state)
        }

        override fun getItemCount(): Int = 1

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): HeaderVH {
            val b = ItemMangaDetailHeaderBinding.inflate(LayoutInflater.from(parent.context), parent, false)
            return HeaderVH(b)
        }

        override fun onBindViewHolder(holder: HeaderVH, position: Int) {
            boundHolder = holder
            holder.bind(state)
        }

        override fun onViewRecycled(holder: HeaderVH) {
            if (boundHolder === holder) boundHolder = null
        }

        inner class HeaderVH(val b: ItemMangaDetailHeaderBinding) : RecyclerView.ViewHolder(b.root) {
            private var syncingChips = false
            private val similarAdapter = MangaCardAdapter(fixedWidthDp = 122, onClick = onOpenSimilar)
            private var shownSimilar: List<UiMangaCard> = emptyList()
            private var shownCover: Any? = null
            private var shownStory: List<StoryRow> = emptyList()

            init {
                b.rvSimilar.setUpCoverRow()
                b.rvSimilar.adapter = similarAdapter
                b.btnLibrary.setOnClickListener { onToggleLibrary() }
                b.btnCategories.setOnClickListener { onShowCategories() }
                b.btnRead.setOnClickListener { onReadPrimary() }
                b.headline.mangaAuthor.setOnClickListener { onOpenAuthor(state.author) }
                b.btnSearchOther.setOnClickListener { onSearchOther() }
                b.btnCast.setOnClickListener { onCast() }
                b.btnChangeCover.setOnClickListener { onChangeCover() }
                b.btnBatch.setOnClickListener { onBatch() }
                b.btnEnding.setOnClickListener { onSeeEnding() }
                b.description.setOnClickListener {
                    descriptionExpanded = !descriptionExpanded
                    b.description.maxLines = if (descriptionExpanded) 100 else 4
                }
                b.tabVolumes.setOnClickListener { onShowVolumes(true) }
                b.tabChapters.setOnClickListener { onShowVolumes(false) }
                b.btnSort.setOnClickListener { onToggleSort() }
                b.chipHideRead.setOnCheckedChangeListener { _, checked ->
                    if (!syncingChips) onToggleHideRead(checked)
                }
                b.chipOnlyLocal.setOnCheckedChangeListener { _, checked ->
                    if (!syncingChips) onToggleOnlyLocal(checked)
                }
                b.chapterFilterInput.addTextChangedListener(object : TextWatcher {
                    override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                    override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                        onFilterQueryChanged(s?.toString().orEmpty())
                    }
                    override fun afterTextChanged(s: Editable?) {}
                })
            }

            fun bind(s: HeaderUiState) {
                val ctx = b.root.context
                b.offlineBanner.visibility = if (s.offlineVisible) View.VISIBLE else View.GONE
                b.headline.mangaTitle.text = s.title
                b.headline.mangaAuthor.text = s.author
                b.headline.mangaAuthor.visibility = if (s.author.isBlank()) View.GONE else View.VISIBLE
                // Without the server there is no page to open.
                val opens = !s.offlineVisible && s.author.isNotBlank()
                b.headline.mangaAuthor.apply {
                    paintFlags = if (opens) paintFlags or Paint.UNDERLINE_TEXT_FLAG else paintFlags and Paint.UNDERLINE_TEXT_FLAG.inv()
                    isClickable = opens
                    isFocusable = opens
                    contentDescription = ctx.getString(R.string.author_open, s.author).takeIf { opens }
                }
                val facts = listOfNotNull(s.meta.ifBlank { null }, s.batchFact.takeIf { s.inLibrary }).joinToString(" · ")
                b.headline.mangaMeta.text = facts
                b.headline.mangaMeta.visibility = if (facts.isBlank()) View.GONE else View.VISIBLE
                if (s.story != shownStory) {
                    shownStory = s.story
                    b.story.showStory(s.story, onOpenStory)
                }
                b.btnCast.visibility = if (s.offlineVisible) View.GONE else View.VISIBLE
                b.description.text = s.description
                b.description.visibility = if (s.description.isBlank()) View.GONE else View.VISIBLE

                if (s.coverModel != null && s.coverModel != shownCover) {
                    shownCover = s.coverModel
                    b.headline.art.show(s.coverModel)
                }

                // Without the server it is not known, and it could not be changed.
                b.btnLibrary.visibility = if (s.offlineVisible) View.GONE else View.VISIBLE
                b.btnLibrary.text = ctx.getString(if (s.inLibrary) R.string.manga_in_library else R.string.manga_add_library)
                b.btnCategories.visibility = if (s.inLibrary && !s.offlineVisible) View.VISIBLE else View.GONE

                b.btnChangeCover.visibility = if (s.inLibrary && !s.offlineVisible) View.VISIBLE else View.GONE
                b.btnEnding.visibility = if (s.showEnding) View.VISIBLE else View.GONE
                b.btnBatch.visibility =
                    if (s.inLibrary && s.canBatch && !s.offlineVisible) View.VISIBLE else View.GONE

                b.btnRead.isEnabled = s.readButtonEnabled
                if (s.readButtonText.isNotEmpty()) b.btnRead.text = s.readButtonText
                b.chaptersCount.text = s.chaptersCountText

                syncingChips = true
                try {
                    b.btnSort.text = if (s.newestFirst) "↓ Recientes" else "↑ Antiguos"
                    if (b.chipHideRead.isChecked != s.hideRead) b.chipHideRead.isChecked = s.hideRead
                    if (b.chipOnlyLocal.isChecked != s.onlyLocal) b.chipOnlyLocal.isChecked = s.onlyLocal
                } finally {
                    syncingChips = false
                }

                if (s.similar != shownSimilar) {
                    shownSimilar = s.similar
                    similarAdapter.submitList(s.similar)
                }
                val similarVisibility = if (s.similar.isEmpty()) View.GONE else View.VISIBLE
                b.similarTitle.visibility = similarVisibility
                b.rvSimilar.visibility = similarVisibility

                bindTabs(s)
                b.btnSort.visibility = if (s.byVolume) View.GONE else View.VISIBLE
                b.chapterChips.visibility = if (s.byVolume) View.GONE else View.VISIBLE
                b.chapterFilterInput.visibility = if (s.showFilterInput) View.VISIBLE else View.GONE

                if (!s.statusText.isNullOrBlank()) {
                    b.chaptersStatus.visibility = View.VISIBLE
                    b.chaptersStatus.text = s.statusText
                } else {
                    b.chaptersStatus.visibility = View.GONE
                }
            }

            private fun bindTabs(s: HeaderUiState) {
                val ctx = b.root.context
                b.tabVolumes.visibility = if (s.hasVolumes) View.VISIBLE else View.GONE
                b.tabChapters.isClickable = s.hasVolumes
                b.tabChapters.isFocusable = s.hasVolumes
                listOf(b.tabVolumes to s.byVolume, b.tabChapters to !s.byVolume).forEach { (tab, selected) ->
                    tab.isSelected = s.hasVolumes && selected
                    tab.setTextColor(ctx.getColor(if (selected) R.color.text_primary else R.color.text_muted))
                    // Smaller as a pair, so that both fit on one line of a phone.
                    tab.textSize = if (s.hasVolumes) 48f else 64f
                }
            }
        }
    }

    private class ChapterListAdapter(
        private val onClick: (Chapter) -> Unit,
        private val onLongClick: (Chapter) -> Unit,
        private val onDownloadAction: (Chapter) -> Unit,
    ) : ListAdapter<ChapterRowUi, ChapterListAdapter.VH>(DIFF) {

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH =
            VH(ItemChapterRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun onBindViewHolder(holder: VH, position: Int) {
            holder.bind(getItem(position))
        }

        inner class VH(val binding: ItemChapterRowBinding) : RecyclerView.ViewHolder(binding.root) {
            init {
                binding.rowContent.setOnClickListener {
                    val pos = bindingAdapterPosition
                    if (pos != RecyclerView.NO_POSITION) onClick(getItem(pos).chapter)
                }
                binding.rowContent.setOnLongClickListener {
                    val pos = bindingAdapterPosition
                    if (pos != RecyclerView.NO_POSITION) onLongClick(getItem(pos).chapter)
                    true
                }
                binding.btnDownloadAction.setOnClickListener {
                    val pos = bindingAdapterPosition
                    if (pos != RecyclerView.NO_POSITION) onDownloadAction(getItem(pos).chapter)
                }
            }

            fun bind(row: ChapterRowUi) {
                val ctx = binding.root.context
                // The next one is what one comes for: a white strip in the page.
                val ink = ctx.getColor(
                    when {
                        row.isNext -> R.color.bg_app
                        row.isRead -> R.color.text_muted
                        else -> R.color.text_primary
                    },
                )
                val soft = if (row.isNext) ink else ctx.getColor(R.color.text_muted)
                binding.root.setBackgroundResource(if (row.isNext) R.drawable.bg_button_primary else R.drawable.bg_row)
                binding.chapterNumber.text = row.number ?: "—"
                binding.chapterNumber.setTextSize(
                    TypedValue.COMPLEX_UNIT_SP,
                    if ((row.number?.length ?: 0) > LARGE_NUMBER_LENGTH) 30f else 46f,
                )
                binding.chapterNumber.setTextColor(ink)
                binding.chapterName.text = row.title
                binding.chapterName.setTextColor(ink)
                val bookmarked = row.chapter.isBookmarked
                // Smaller than the line of the title, so the row keeps its height.
                val mark = if (bookmarked) {
                    val size = (BOOKMARK_DP * ctx.resources.displayMetrics.density).toInt()
                    ctx.getDrawable(R.drawable.ic_bookmark)?.mutate()?.apply {
                        setTint(if (row.isNext) ink else ctx.obi())
                        setBounds(0, 0, size, size)
                    }
                } else {
                    null
                }
                binding.chapterName.setCompoundDrawablesRelative(mark, null, null, null)
                binding.chapterMeta.setTextColor(soft)
                binding.downloadState.setTextColor(ink)
                val meta = if (row.isNext) {
                    listOf(ctx.getString(R.string.manga_next), row.metaText).filter { it.isNotEmpty() }.joinToString(" · ")
                } else {
                    row.metaText
                }
                binding.chapterMeta.text = meta
                binding.chapterMeta.visibility = if (meta.isEmpty()) View.GONE else View.VISIBLE
                // The number is apart and means little by itself.
                val spoken = if (bookmarked) ctx.getString(R.string.manga_bookmarked) else ""
                binding.root.contentDescription =
                    listOf(row.chapter.name, spoken, meta).filter { it.isNotEmpty() }.joinToString()

                val state = when (row.downloadState) {
                    ChapterDownloadState.DOWNLOADING -> if (row.downloadPercent >= 0) "${row.downloadPercent} %" else "…"
                    ChapterDownloadState.QUEUED -> ctx.getString(R.string.manga_queued)
                    else -> null
                }
                binding.downloadState.text = state
                binding.downloadState.visibility = if (state == null) View.GONE else View.VISIBLE

                val (icon, tint, action) = when (row.downloadState) {
                    ChapterDownloadState.DOWNLOADING, ChapterDownloadState.QUEUED ->
                        Triple(R.drawable.ic_close, R.color.text_secondary, R.string.action_cancel)
                    ChapterDownloadState.FAILED -> Triple(R.drawable.ic_error, R.color.danger, R.string.action_retry)
                    ChapterDownloadState.DOWNLOADED -> Triple(R.drawable.ic_check, R.color.success, R.string.action_delete)
                    ChapterDownloadState.NONE ->
                        Triple(R.drawable.ic_download, R.color.text_secondary, R.string.manga_download_menu)
                }
                binding.btnDownloadAction.setImageResource(icon)
                binding.btnDownloadAction.setColorFilter(if (row.isNext) ink else ctx.getColor(tint))
                binding.btnDownloadAction.contentDescription = ctx.getString(action)
            }
        }

        companion object {
            /** «1234», «12.5». */
            private const val LARGE_NUMBER_LENGTH = 4
            private const val BOOKMARK_DP = 14

            private val DIFF = object : DiffUtil.ItemCallback<ChapterRowUi>() {
                override fun areItemsTheSame(oldItem: ChapterRowUi, newItem: ChapterRowUi): Boolean =
                    oldItem.chapter.id == newItem.chapter.id

                override fun areContentsTheSame(oldItem: ChapterRowUi, newItem: ChapterRowUi): Boolean =
                    oldItem.chapter.isBookmarked == newItem.chapter.isBookmarked &&
                    oldItem.number == newItem.number &&
                        oldItem.title == newItem.title &&
                        oldItem.metaText == newItem.metaText &&
                        oldItem.isRead == newItem.isRead &&
                        oldItem.isNext == newItem.isNext &&
                        oldItem.downloadState == newItem.downloadState &&
                        oldItem.downloadPercent == newItem.downloadPercent
            }
        }
    }

    companion object {
        private const val POLL_MS = 2_500L
        private const val MAX_POLL_FAILURES = 5
        private const val EXTRA_MANGA_ID = "manga_id"
        private const val EXTRA_TITLE = "title"
        private const val EXTRA_THUMB_URL = "thumb_url"

        fun createIntent(context: Context, mangaId: Int, title: String, thumbUrl: String? = null): Intent =
            Intent(context, MangaDetailActivity::class.java).apply {
                putExtra(EXTRA_MANGA_ID, mangaId)
                putExtra(EXTRA_TITLE, title)
                putExtra(EXTRA_THUMB_URL, thumbUrl)
            }
    }
}
