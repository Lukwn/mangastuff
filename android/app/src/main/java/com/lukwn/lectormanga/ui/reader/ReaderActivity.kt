package com.lukwn.lectormanga.ui.reader

import android.animation.ValueAnimator
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Rect
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.AccelerateDecelerateInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.SeekBar
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.updatePadding
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.clips.ClipDraft
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.prefs.EffectiveReaderSettings
import com.lukwn.lectormanga.data.prefs.ReaderMode
import com.lukwn.lectormanga.data.prefs.ReadingDirection
import com.lukwn.lectormanga.data.prefs.ScreenOrientationLock
import com.lukwn.lectormanga.data.progress.ChapterProgressTracker
import com.lukwn.lectormanga.data.progress.ReadState
import com.lukwn.lectormanga.databinding.ActivityReaderBinding
import com.lukwn.lectormanga.ui.clips.ClipsActivity
import com.lukwn.lectormanga.ui.common.Dialogs
import com.lukwn.lectormanga.ui.ending.EndingActivity
import com.lukwn.lectormanga.ui.ending.isSeriesFinished
import com.lukwn.lectormanga.ui.reader.clipping.ClipOverlay
import com.lukwn.lectormanga.ui.reader.clipping.Cut
import com.lukwn.lectormanga.ui.reader.clipping.Point
import com.lukwn.lectormanga.ui.reader.clipping.cutImage
import kotlin.math.roundToInt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

data class ChapterNavEntry(
    val id: Int,
    val name: String,
    val chapterNumber: Double,
    val sourceOrder: Int,
    val lastPageRead: Int,
    val isRead: Boolean,
)

private class ClipChapter(
    val mangaId: Int,
    val mangaTitle: String,
    val chapterId: Int,
    val chapterName: String,
    val pageCount: Int,
)

class ReaderActivity : FragmentActivity() {

    private lateinit var binding: ActivityReaderBinding
    private val container get() = (application as LectorMangaApp).container

    private var mangaId: Int = 0
    private var mangaTitle: String = ""
    private var chapterId: Int = 0
    /** Set while the chapter was opened to look at this page, which is not reading it. */
    private var visitPage: Int? = null
    private var chapters: List<ChapterNavEntry> = emptyList() // oldest -> newest
    /** Null when the list could only come from the downloads. */
    private var serverChapters: List<Chapter>? = null
    private var activeSource: ReaderPageSource? = null
    private var activeMode: ReaderMode = ReaderMode.CASCADE
    private var cascadeView: CascadeReaderView? = null
    private var pagedView: PagedReaderView? = null

    private var currentPage: Int = 0
    private var totalPages: Int = 0
    private var hudVisible: Boolean = false
    private var progressDebounceJob: Job? = null
    private var isScrubbing: Boolean = false
    private val progress = ChapterProgressTracker()
    private var loadJob: Job? = null
    private var nextChapterPrefetched: Boolean = false
    private var clipOverlay: ClipOverlay? = null
    /** Clippings made since the reader was opened. */
    private var clipCount = 0
    /** Set when the chapter being read is the last one of a series that is over. */
    private var seriesFinished = false
    private var finishedJob: Job? = null
    private var openingEnding = false

    private val closeClipOnBack = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = closeClip()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityReaderBinding.inflate(layoutInflater)
        setContentView(binding.root)

        mangaId = intent.getIntExtra(EXTRA_MANGA_ID, 0)
        mangaTitle = intent.getStringExtra(EXTRA_MANGA_TITLE).orEmpty()
        chapterId = intent.getIntExtra(EXTRA_CHAPTER_ID, 0)
        visitPage = if (intent.hasExtra(EXTRA_PAGE)) intent.getIntExtra(EXTRA_PAGE, 0) else null

        WindowCompat.setDecorFitsSystemWindows(window, false)
        val corner = binding.hudCorner.paddingTop
        val chapterTop = binding.hudChapter.paddingTop
        val bottom = binding.hudBottom.paddingBottom
        ViewCompat.setOnApplyWindowInsetsListener(binding.readerRoot) { _, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            // The ink reaches the edges of the screen; what is in it does not.
            binding.hudChapter.updatePadding(left = bars.left, top = chapterTop + bars.top)
            binding.hudCorner.updatePadding(top = corner + bars.top, right = corner + bars.right)
            binding.hudBottom.updatePadding(left = bars.left, right = bars.right, bottom = bottom + bars.bottom)
            insets
        }
        setHudVisible(false)

        binding.btnBack.setOnClickListener { finish() }
        binding.btnErrorBack.setOnClickListener { finish() }
        binding.btnErrorRetry.setOnClickListener { loadChapter(chapterId, startAtEnd = false) }
        binding.chapterPicker.setOnClickListener { showChapterPicker() }
        binding.btnSettings.setOnClickListener { openSettings() }
        binding.btnCut.setOnClickListener { openClip(pagesOnScreen(), press = null) }
        setCutEnabled(false)
        onBackPressedDispatcher.addCallback(this, closeClipOnBack)
        binding.btnPrevChapter.setOnClickListener { navigateAdjacentChapter(-1) }
        binding.btnNextChapter.setOnClickListener { navigateAdjacentChapter(1) }
        binding.btnQuickMode.setOnClickListener { cycleMode() }

        binding.pageScrubber.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                if (!fromUser || totalPages <= 0) return
                val page = progress.coerceIn(0, totalPages - 1)
                binding.hudPageLabel.text = "${page + 1} / $totalPages"
            }

            override fun onStartTrackingTouch(seekBar: SeekBar?) {
                isScrubbing = true
            }

            override fun onStopTrackingTouch(seekBar: SeekBar?) {
                isScrubbing = false
                if (totalPages <= 0) return
                val page = (seekBar?.progress ?: 0).coerceIn(0, totalPages - 1)
                cascadeView?.goToPage(page)
                pagedView?.goToPage(page)
            }
        })

        val initialSettings = container.prefs.effectiveReaderSettings(mangaId)
        applyWindowFlags(initialSettings)
        applyScrubberDirection(initialSettings)
        loadChapterListAndStart()
    }

    private fun loadChapterListAndStart() {
        lifecycleScope.launch {
            val remoteList = fetchChapterList()
            val localList = container.db.localLibraryDao().getChaptersForManga(mangaId)
            serverChapters = remoteList?.takeIf { it.isNotEmpty() }

            val entries = if (!remoteList.isNullOrEmpty()) {
                remoteList.sortedBy { it.sourceOrder }.map {
                    ChapterNavEntry(it.id, it.name, it.chapterNumber, it.sourceOrder, it.lastPageRead, it.isRead)
                }
            } else {
                localList.sortedBy { it.sourceOrder }.map {
                    ChapterNavEntry(it.id, it.name, it.chapterNumber, it.sourceOrder, it.lastPageRead, it.isRead)
                }
            }
            chapters = entries
            if (chapterId == 0 && entries.isNotEmpty()) {
                chapterId = entries.first().id
            }
            loadChapter(chapterId, startAtEnd = false)
        }
    }

    /**
     * Server chapter list, which also brings progress made on other devices. A downloaded
     * chapter must open offline, so it does not wait for a server that does not answer.
     */
    private suspend fun fetchChapterList(): List<Chapter>? {
        if (container.prefs.offlineMode) return null
        val request = container.appScope.async { runCatching { container.progress.chapters(mangaId) }.getOrNull() }
        val isDownloaded = container.db.localLibraryDao().getChapter(chapterId) != null
        return if (isDownloaded) withTimeoutOrNull(LIST_TIMEOUT_MS) { request.await() } else request.await()
    }

    private fun loadChapter(targetChapterId: Int, startAtEnd: Boolean) {
        flushProgressNow()
        closeClip()
        setCutEnabled(false)
        loadJob?.cancel()
        // From here until the new chapter is ready there is no progress to save.
        progress.clear()
        binding.readerContainer.removeAllViews()
        cascadeView = null
        pagedView = null
        totalPages = 0
        if (targetChapterId != chapterId) visitPage = null
        chapterId = targetChapterId
        nextChapterPrefetched = false
        finishedJob?.cancel()
        seriesFinished = false
        binding.loadingOverlay.visibility = View.VISIBLE
        binding.errorOverlay.visibility = View.GONE
        binding.hudMangaTitle.text = mangaTitle

        val navEntry = chapters.find { it.id == targetChapterId }
        binding.hudChapterName.text = navEntry?.name.orEmpty()

        activeSource?.close()
        activeSource = null

        loadJob = lifecycleScope.launch {
            var opened: ReaderPageSource? = null
            try {
                // Check Room first so downloaded chapters open instantaneously offline.
                val localCh = container.db.localLibraryDao().getChapter(targetChapterId)
                val hasLocalFile = localCh != null &&
                    withContext(Dispatchers.IO) { container.safStorage.exists(localCh.cbzUri) }
                val state: ReadState
                val source: ReaderPageSource
                if (localCh != null && hasLocalFile) {
                    state = ReadState(localCh.lastPageRead, localCh.isRead)
                    source = ReaderPageSource(
                        context = this@ReaderActivity,
                        chapterId = targetChapterId,
                        localCbzUri = localCh.cbzUri,
                        remoteUrls = emptyList(),
                        safStorage = container.safStorage,
                        okHttpClient = container.httpClient.authClient,
                        suwayomiApi = container.suwayomiApi,
                    )
                } else {
                    val pagesResult = container.suwayomiApi.fetchChapterPages(targetChapterId)
                    state = container.progress.mergeOne(
                        chapterId = targetChapterId,
                        server = ReadState(
                            page = pagesResult.chapter?.lastPageRead ?: navEntry?.lastPageRead ?: 0,
                            isRead = pagesResult.chapter?.isRead ?: (navEntry?.isRead == true),
                        ),
                        lastReadAt = pagesResult.chapter?.lastReadAt,
                    )
                    source = ReaderPageSource(
                        context = this@ReaderActivity,
                        chapterId = targetChapterId,
                        localCbzUri = null,
                        remoteUrls = pagesResult.pages,
                        safStorage = container.safStorage,
                        okHttpClient = container.httpClient.authClient,
                        suwayomiApi = container.suwayomiApi,
                    )
                }
                opened = source
                withContext(Dispatchers.IO) { source.open() }

                if (source.pageCount <= 0) {
                    throw IllegalStateException("Este capítulo no contiene páginas.")
                }

                activeSource = source
                opened = null
                totalPages = source.pageCount
                val visit = visitPage?.coerceIn(0, totalPages - 1)
                currentPage = when {
                    visit != null -> visit
                    startAtEnd -> (totalPages - 1).coerceAtLeast(0)
                    !state.isRead -> state.page.coerceIn(0, totalPages - 1)
                    else -> 0
                }
                if (visit != null) {
                    val limit = ChapterProgressTracker.visitLimit(state.page, state.isRead, visit)
                    progress.begin(targetChapterId, state.page, state.isRead, untouchedUpTo = limit)
                } else {
                    progress.begin(targetChapterId, currentPage, state.isRead)
                    // Only looking at a page does not queue any download.
                    serverChapters?.let { container.readingDownloads.onChapterOpened(mangaId, targetChapterId, it) }
                }

                val origin = getString(if (source.isLocal) R.string.local_badge else R.string.online_badge)
                binding.hudChapterName.text = listOfNotNull(navEntry?.name, origin).joinToString(" · ")

                val idx = chapters.indexOfFirst { it.id == targetChapterId }
                binding.btnPrevChapter.alpha = if (idx > 0) 1f else 0.35f
                binding.btnNextChapter.alpha = if (idx in 0 until chapters.lastIndex) 1f else 0.35f

                binding.pageScrubber.max = (totalPages - 1).coerceAtLeast(0)
                binding.loadingOverlay.visibility = View.GONE

                mountReaderView(container.prefs.effectiveReaderSettings(mangaId), currentPage)
                setCutEnabled(true)
                checkSeriesFinished(targetChapterId)
            } catch (ce: CancellationException) {
                opened?.close()
                throw ce
            } catch (t: Throwable) {
                opened?.close()
                binding.loadingOverlay.visibility = View.GONE
                binding.errorOverlay.visibility = View.VISIBLE
                binding.errorText.text = t.message ?: "No se pudo abrir el capítulo."
            }
        }
    }

    private fun mountReaderView(settings: EffectiveReaderSettings, initialPage: Int) {
        val source = activeSource ?: return
        activeMode = settings.mode
        applyWindowFlags(settings)
        applyScrubberDirection(settings)

        binding.readerContainer.removeAllViews()
        cascadeView = null
        pagedView = null

        val end = chapterEnd()

        updateQuickModeLabel(settings)

        if (settings.mode == ReaderMode.CASCADE) {
            val view = CascadeReaderView(this)
            view.onPageChanged = { page ->
                onPageUpdated(page, "${page + 1} / $totalPages")
            }
            view.onToggleHud = { setHudVisible(!hudVisible) }
            view.onNextChapter = { navigateAdjacentChapter(1) }
            view.onBackToManga = { finish() }
            view.onFinish = ::openEnding
            view.onLongPress = ::onPageLongPress
            binding.readerContainer.addView(view)
            view.bind(
                source = source,
                coroutineScope = lifecycleScope,
                initialPage = initialPage,
                preloadAhead = settings.preloadAhead,
                tapZones = settings.tapZones,
                pageTransitions = settings.pageTransitions,
                cascadeGapDp = settings.cascadeGapDp,
                backgroundColor = settings.background.colorInt,
                end = end,
            )
            cascadeView = view
        } else {
            val view = PagedReaderView(this)
            view.onSpreadChanged = { page, label ->
                onPageUpdated(page, label)
            }
            view.onToggleHud = { setHudVisible(!hudVisible) }
            view.onNextChapter = { navigateAdjacentChapter(1) }
            view.onPrevChapter = { navigateAdjacentChapter(-1, startAtEnd = true) }
            view.onBackToManga = { finish() }
            view.onFinish = ::openEnding
            view.onLongPress = ::onPageLongPress
            binding.readerContainer.addView(view)
            view.bind(
                source = source,
                coroutineScope = lifecycleScope,
                initialPage = initialPage,
                doublePage = settings.mode == ReaderMode.DOUBLE_PAGE,
                direction = settings.direction,
                fit = settings.fit,
                singleCover = settings.singleCover,
                preloadAhead = settings.preloadAhead,
                tapZones = settings.tapZones,
                pageTransitions = settings.pageTransitions,
                backgroundColor = settings.background.colorInt,
                end = end,
            )
            pagedView = view
        }
        updateFloatingPill(settings)
    }

    private fun chapterEnd(): ChapterEnd {
        val idx = chapters.indexOfFirst { it.id == chapterId }
        return ChapterEnd(
            read = chapters.getOrNull(idx),
            next = if (idx < 0) null else chapters.getOrNull(idx + 1),
            // This one may not be saved as read yet.
            left = chapters.count { !it.isRead && it.id != chapterId },
            finished = seriesFinished,
            mangaTitle = mangaTitle,
        )
    }

    /** Only the last chapter can end a series; asked in the background, and only with a server. */
    private fun checkSeriesFinished(loaded: Int) {
        if (container.prefs.offlineMode || chapters.lastOrNull()?.id != loaded) return
        // Looking at a page is not reading the chapter.
        val justRead = loaded.takeIf { visitPage == null }
        finishedJob = lifecycleScope.launch {
            val finished = try {
                val manga = container.suwayomiApi.manga(mangaId)
                isSeriesFinished(manga.status, container.progress.chapters(mangaId), justRead)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                false
            }
            if (!finished) return@launch
            seriesFinished = true
            cascadeView?.setEnd(chapterEnd())
            pagedView?.setEnd(chapterEnd())
        }
    }

    private fun openEnding() {
        if (openingEnding) return
        openingEnding = true
        flushProgressNow()
        val justRead = chapterId.takeIf { visitPage == null }
        startActivity(EndingActivity.createIntent(this, mangaId, mangaTitle, justRead))
    }

    override fun onResume() {
        super.onResume()
        openingEnding = false
    }

    private fun updateQuickModeLabel(settings: EffectiveReaderSettings) {
        binding.btnQuickMode.text = when (settings.mode) {
            ReaderMode.CASCADE -> "Cascada"
            ReaderMode.SINGLE_PAGE -> "Simple · ${settings.direction.name}"
            ReaderMode.DOUBLE_PAGE -> "Doble · ${settings.direction.name}"
        }
    }

    private fun applyScrubberDirection(settings: EffectiveReaderSettings) {
        val isRtl = settings.mode != ReaderMode.CASCADE && settings.direction == ReadingDirection.RTL
        val dir = if (isRtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
        binding.scrubberRow.layoutDirection = dir
        binding.pageScrubber.layoutDirection = dir
        // Their arrows turn around, but by themselves they are not drawn again.
        binding.btnPrevChapter.invalidate()
        binding.btnNextChapter.invalidate()
    }

    private fun updateFloatingPill(settings: EffectiveReaderSettings) {
        binding.floatingPagePill.visibility =
            if (!hudVisible && settings.showPageNumber && totalPages > 0) View.VISIBLE else View.GONE
    }

    private fun onPageUpdated(page: Int, label: String) {
        currentPage = page
        binding.floatingPagePill.text = label
        if (!isScrubbing) {
            binding.hudPageLabel.text = label
            binding.pageScrubber.progress = page.coerceIn(0, binding.pageScrubber.max)
        }

        if (progress.onPage(page, totalPages)) {
            serverChapters = serverChapters?.map { if (it.id == chapterId) it.copy(isRead = true) else it }
            container.readingDownloads.onChapterFinished(chapterId, chapters.map { it.id })
        }
        scheduleProgressSave()

        if (!nextChapterPrefetched && totalPages > 4 && page >= totalPages - 4) {
            nextChapterPrefetched = true
            prefetchNextChapterMeta()
        }
    }

    private fun prefetchNextChapterMeta() {
        val idx = chapters.indexOfFirst { it.id == chapterId }
        if (idx !in 0 until chapters.lastIndex) return
        val nextId = chapters[idx + 1].id
        lifecycleScope.launch {
            if (container.db.localLibraryDao().getChapter(nextId) == null) {
                runCatching { container.suwayomiApi.fetchChapterPages(nextId) }
            }
        }
    }

    private fun scheduleProgressSave() {
        progressDebounceJob?.cancel()
        progressDebounceJob = lifecycleScope.launch {
            delay(1500)
            saveProgress()
        }
    }

    private fun flushProgressNow() {
        progressDebounceJob?.cancel()
        saveProgress()
    }

    private fun saveProgress() {
        val state = progress.takeUnsaved() ?: return
        // Runs outside this activity's scope: it must finish even if the reader is closing.
        container.progress.save(state.chapterId, mangaId, state.page, state.isRead)
    }

    private fun navigateAdjacentChapter(delta: Int, startAtEnd: Boolean = false) {
        val idx = chapters.indexOfFirst { it.id == chapterId }
        if (idx < 0) return
        val targetIdx = idx + delta
        if (targetIdx !in chapters.indices) return
        loadChapter(chapters[targetIdx].id, startAtEnd = startAtEnd)
    }

    private fun showChapterPicker() {
        if (chapters.isEmpty()) return
        val reversed = chapters.asReversed()
        val labels = reversed.map { if (it.isRead) "✓ ${it.name}" else it.name }.toTypedArray()
        val checked = reversed.indexOfFirst { it.id == chapterId }
        Dialogs.builder(this)
            .setTitle(R.string.manga_chapters)
            .setSingleChoiceItems(labels, checked) { dialog, which ->
                dialog.dismiss()
                val chosen = reversed[which]
                if (chosen.id != chapterId) {
                    loadChapter(chosen.id, startAtEnd = false)
                }
            }
            .setNegativeButton(R.string.action_close, null)
            .show()
    }

    private fun openSettings() {
        val sheet = ReaderSettingsSheet.newInstance(mangaId)
        sheet.onSettingsChanged = {
            val settings = container.prefs.effectiveReaderSettings(mangaId)
            applyWindowFlags(settings)
            applyScrubberDirection(settings)
            updateQuickModeLabel(settings)
            updateFloatingPill(settings)
            if (settings.mode != activeMode) {
                mountReaderView(settings, currentPage)
            } else {
                cascadeView?.updateSettings(
                    preloadAhead = settings.preloadAhead,
                    tapZones = settings.tapZones,
                    pageTransitions = settings.pageTransitions,
                    cascadeGapDp = settings.cascadeGapDp,
                    backgroundColor = settings.background.colorInt,
                )
                pagedView?.updateSettings(
                    direction = settings.direction,
                    fit = settings.fit,
                    singleCover = settings.singleCover,
                    preloadAhead = settings.preloadAhead,
                    tapZones = settings.tapZones,
                    pageTransitions = settings.pageTransitions,
                    backgroundColor = settings.background.colorInt,
                )
            }
        }
        sheet.show(supportFragmentManager, "reader_settings")
    }

    private fun cycleMode() {
        val state = container.prefs.readerSettings
        val current = container.prefs.effectiveReaderSettings(mangaId).mode
        val next = when (current) {
            ReaderMode.CASCADE -> ReaderMode.SINGLE_PAGE
            ReaderMode.SINGLE_PAGE -> ReaderMode.DOUBLE_PAGE
            ReaderMode.DOUBLE_PAGE -> ReaderMode.CASCADE
        }
        val existing = state.mangaOverrides[mangaId] ?: com.lukwn.lectormanga.data.prefs.MangaReaderOverride()
        container.prefs.readerSettings = state.copy(
            mangaOverrides = state.mangaOverrides + (mangaId to existing.copy(mode = next)),
        )
        mountReaderView(container.prefs.effectiveReaderSettings(mangaId), currentPage)
    }

    private fun applyWindowFlags(settings: EffectiveReaderSettings) {
        if (settings.keepScreenOn) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }

        val desiredOrientation = when (settings.orientationLock) {
            ScreenOrientationLock.AUTO -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            ScreenOrientationLock.PORTRAIT -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
            ScreenOrientationLock.LANDSCAPE -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }
        if (requestedOrientation != desiredOrientation) {
            requestedOrientation = desiredOrientation
        }

        binding.readerRoot.setBackgroundColor(settings.background.colorInt)

        if (settings.dimOverlayPercent > 0) {
            binding.dimOverlay.visibility = View.VISIBLE
            binding.dimOverlay.alpha = (settings.dimOverlayPercent / 100f).coerceIn(0f, 0.7f)
        } else {
            binding.dimOverlay.visibility = View.GONE
        }
    }

    private fun setHudVisible(visible: Boolean) {
        hudVisible = visible
        binding.hudTop.visibility = if (visible) View.VISIBLE else View.GONE
        binding.hudBottom.visibility = if (visible) View.VISIBLE else View.GONE
        updateFloatingPill(container.prefs.effectiveReaderSettings(mangaId))

        val controller = WindowInsetsControllerCompat(window, binding.root)
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        if (visible) {
            controller.show(WindowInsetsCompat.Type.systemBars())
        } else {
            controller.hide(WindowInsetsCompat.Type.systemBars())
        }
    }

    private fun setCutEnabled(enabled: Boolean) {
        binding.btnCut.isEnabled = enabled
        binding.btnCut.alpha = if (enabled) 1f else 0.35f
    }

    private fun pagesOnScreen(): List<ReaderPageOnScreen> =
        cascadeView?.pagesOnScreen() ?: pagedView?.pagesOnScreen().orEmpty()

    private fun onPageLongPress(x: Float, y: Float): Boolean {
        if (clipOverlay != null) return false
        val pages = pagesOnScreen()
        val held = pages.any {
            x >= it.rect.left && x <= it.rect.left + it.rect.width && y >= it.rect.top && y <= it.rect.top + it.rect.height
        }
        if (held) openClip(pages, Point(x, y))
        return held
    }

    private fun openClip(pages: List<ReaderPageOnScreen>, press: Point?) {
        if (pages.isEmpty() || clipOverlay != null) return
        // Taken now: what is saved belongs to the pages being looked at.
        val chapter = ClipChapter(
            mangaId = mangaId,
            mangaTitle = mangaTitle.take(MAX_NAME).ifBlank { getString(R.string.clip_untitled) },
            chapterId = chapterId,
            chapterName = chapters.find { it.id == chapterId }?.name.orEmpty().take(MAX_NAME)
                .ifBlank { getString(R.string.clip_chapter_fallback, chapterId) },
            pageCount = totalPages,
        )
        val overlay = ClipOverlay(this)
        overlay.onClose = ::closeClip
        overlay.onSave = { cut ->
            closeClip()
            saveClip(chapter, cut)
        }
        clipOverlay = overlay
        closeClipOnBack.isEnabled = true
        binding.readerRoot.addView(overlay)
        overlay.open(binding.readerRoot, pages, press, lifecycleScope)
    }

    private fun closeClip() {
        val overlay = clipOverlay ?: return
        clipOverlay = null
        closeClipOnBack.isEnabled = false
        overlay.release()
        binding.readerRoot.removeView(overlay)
    }

    private fun saveClip(chapter: ClipChapter, cut: Cut) {
        setHudVisible(true)
        flyToButton(cut)
        val clips = container.clips
        // Outside this activity: leaving the reader must not lose it.
        container.appScope.launch {
            val saved = runCatching {
                val image = try {
                    cutImage(cut.region, cut.area)
                } finally {
                    cut.region.close()
                }
                clips.save(
                    ClipDraft(
                        mangaId = chapter.mangaId,
                        mangaTitle = chapter.mangaTitle,
                        chapterId = chapter.chapterId,
                        chapterName = chapter.chapterName,
                        page = cut.page,
                        pageCount = chapter.pageCount,
                        area = cut.area,
                        width = image.width,
                        height = image.height,
                        image = image.bytes,
                    ),
                )
            }
            withContext(Dispatchers.Main) {
                if (isDestroyed) return@withContext
                if (saved.isSuccess) {
                    clipCount++
                    binding.cutCount.text = clipCount.toString()
                    binding.cutCount.visibility = View.VISIBLE
                    binding.notice.show(getString(R.string.clip_saved), getString(R.string.clip_view), {
                        startActivity(ClipsActivity.createIntent(this@ReaderActivity))
                    }, autoHide = true)
                } else {
                    binding.notice.show(getString(R.string.clip_save_failed), getString(R.string.action_close), autoHide = false)
                }
            }
        }
    }

    /** The clipping leaves the page and lands on the button it was cut with. */
    private fun flyToButton(cut: Cut) {
        if (!ValueAnimator.areAnimatorsEnabled()) return
        val picture = ImageView(this).apply {
            setImageBitmap(cut.picture)
            scaleType = ImageView.ScaleType.FIT_XY
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        val from = cut.rect
        val params = FrameLayout.LayoutParams(from.width.roundToInt(), from.height.roundToInt())
        binding.readerRoot.addView(picture, params)
        picture.x = from.left
        picture.y = from.top
        // Once the controls are laid out, to know where the button is.
        binding.readerRoot.post {
            val target = Rect(0, 0, binding.btnCut.width, binding.btnCut.height)
            binding.readerRoot.offsetDescendantRectToMyCoords(binding.btnCut, target)
            val scale = FLIGHT_LANDING_DP * resources.displayMetrics.density / maxOf(from.width, from.height, 1f)
            picture.animate()
                .x(target.exactCenterX() - from.width / 2)
                .y(target.exactCenterY() - from.height / 2)
                .scaleX(scale)
                .scaleY(scale)
                .setDuration(FLIGHT_MS)
                .setInterpolator(AccelerateDecelerateInterpolator())
                .withEndAction { binding.readerRoot.removeView(picture) }
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        // The pages have moved: what it shows is no longer where they are.
        closeClip()
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        val volume = keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN
        if (volume && clipOverlay != null) return true
        val settings = container.prefs.effectiveReaderSettings(mangaId)
        if (settings.volumeKeysNav) {
            val mult = if (settings.invertVolumeKeys) -1 else 1
            when (keyCode) {
                KeyEvent.KEYCODE_VOLUME_DOWN -> {
                    cascadeView?.step(1 * mult) ?: pagedView?.step(1 * mult)
                    return true
                }
                KeyEvent.KEYCODE_VOLUME_UP -> {
                    cascadeView?.step(-1 * mult) ?: pagedView?.step(-1 * mult)
                    return true
                }
            }
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onPause() {
        super.onPause()
        flushProgressNow()
    }

    override fun onDestroy() {
        progressDebounceJob?.cancel()
        closeClip()
        activeSource?.close()
        activeSource = null
        super.onDestroy()
    }

    companion object {
        private const val LIST_TIMEOUT_MS = 3_000L
        /** The server rejects longer names for good. */
        private const val MAX_NAME = 500
        private const val FLIGHT_MS = 600L
        private const val FLIGHT_LANDING_DP = 26
        private const val EXTRA_MANGA_ID = "manga_id"
        private const val EXTRA_MANGA_TITLE = "manga_title"
        private const val EXTRA_CHAPTER_ID = "chapter_id"
        private const val EXTRA_PAGE = "page"

        /** With a [page] (0-based), the chapter is opened there as a visit that keeps the progress. */
        fun createIntent(
            context: Context,
            mangaId: Int,
            mangaTitle: String,
            chapterId: Int,
            page: Int? = null,
        ): Intent =
            Intent(context, ReaderActivity::class.java).apply {
                putExtra(EXTRA_MANGA_ID, mangaId)
                putExtra(EXTRA_MANGA_TITLE, mangaTitle)
                putExtra(EXTRA_CHAPTER_ID, chapterId)
                page?.let { putExtra(EXTRA_PAGE, it) }
            }
    }
}
