package com.lukwn.lectormanga.ui.clips

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextPaint
import android.text.style.ForegroundColorSpan
import android.text.style.MetricAffectingSpan
import android.text.style.RelativeSizeSpan
import android.view.View
import android.view.ViewGroup
import android.widget.RadioButton
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.ConcatAdapter
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.viewpager2.widget.ViewPager2
import com.lukwn.lectormanga.AppContainer
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.clips.Clip
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.data.network.BookmarkedChapter
import com.lukwn.lectormanga.data.network.ChapterManga
import com.lukwn.lectormanga.databinding.ActivityClipsBinding
import com.lukwn.lectormanga.databinding.ItemClipsHeaderBinding
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.common.readable
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import com.lukwn.lectormanga.ui.widget.ViewAdapter
import java.util.concurrent.CancellationException
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** What was cut out of the pages, and the bookmarked chapters. */
class ClipsActivity : FragmentActivity() {

    private lateinit var binding: ActivityClipsBinding
    private lateinit var header: ItemClipsHeaderBinding
    private lateinit var adapter: ClipsAdapter
    private lateinit var pagerAdapter: ClipPagerAdapter
    private val container get() = (application as LectorMangaApp).container

    private var showBookmarks = false
    private var filter: Int? = null
    private var openId: String? = null

    private var clips: List<Clip> = emptyList()
    private var clipsLoaded = false
    private var clipsError: String? = null
    private var loadingClips: Job? = null

    private var bookmarks: List<BookmarkedChapter>? = null
    private var bookmarksError: String? = null
    private var loadingBookmarks: Job? = null
    /** By chapter: what the server is known to have, and the last change asked for. */
    private val confirmed = HashMap<Int, Boolean>()
    private val latestToggle = HashMap<Int, Int>()
    private var toggles = 0

    private var shownChips: List<Any?>? = null

    private val closeViewer = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = close()
    }

    /** Android 8 and 9: the reader says where to save, which needs no storage permission. */
    private val createDocument = registerForActivityResult(ActivityResultContracts.CreateDocument("image/*")) { uri ->
        val app = applicationContext
        if (uri == null) {
            ClipExport.tempFile(app).delete()
            download.value = Download.Idle
        } else {
            download.value = Download.Busy
            container.appScope.launch(Dispatchers.IO) { writePicked(app, uri) }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        savedInstanceState?.let {
            showBookmarks = it.getBoolean(STATE_BOOKMARKS)
            filter = if (it.containsKey(STATE_FILTER)) it.getInt(STATE_FILTER) else null
            openId = it.getString(STATE_OPEN)
        }
        binding = ActivityClipsBinding.inflate(layoutInflater)
        setContentView(binding.root)
        WindowInsetsHelper.applyEdgeToEdge(activity = this, root = binding.root)
        binding.btnBack.setOnClickListener { finish() }

        // Before the header: it is inflated against the list, which asks it for the layout params.
        binding.list.layoutManager = LinearLayoutManager(this)
        header = ItemClipsHeaderBinding.inflate(layoutInflater, binding.list, false)
        header.tabClips.setOnClickListener { select(bookmarks = false) }
        header.tabBookmarks.setOnClickListener { select(bookmarks = true) }
        adapter = ClipsAdapter(
            resolveUrl = container.suwayomiApi::resolveUrl,
            onRetry = ::retry,
            onOpenClip = {
                openId = it.id
                render()
            },
            onOpenManga = ::openManga,
            onOpenChapter = { startActivity(ReaderActivity.createIntent(this, it.manga.id, it.manga.title, it.id)) },
            onToggle = ::toggle,
        )
        // After a rotation the place in the list comes back only once the whole list has.
        adapter.stateRestorationPolicy = RecyclerView.Adapter.StateRestorationPolicy.PREVENT
        binding.list.adapter = ConcatAdapter(ViewAdapter(header.root), adapter)
        // Rows are replaced as they are: fading them would only flash the images.
        binding.list.itemAnimator = null
        binding.list.addOnLayoutChangeListener { view, left, _, right, _, oldLeft, _, oldRight, _ ->
            if (right - left != oldRight - oldLeft) view.post { render() }
        }
        // A new screen has no picker open: what an earlier one left waiting for it is given up.
        if (savedInstanceState == null && download.value.let { it is Download.Ready || it == Download.Picking }) {
            ClipExport.tempFile(this).delete()
            download.value = Download.Idle
        }
        setUpViewer()
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { download.collect(::showDownload) }
        }
        render()
        load()
    }

    override fun onRestart() {
        super.onRestart()
        load()
    }

    override fun onStop() {
        super.onStop()
        // Unmarked rows stay, dimmed, only while the screen is being looked at.
        if (!isChangingConfigurations) {
            bookmarks = bookmarks?.filter { it.isBookmarked }
            render()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean(STATE_BOOKMARKS, showBookmarks)
        filter?.let { outState.putInt(STATE_FILTER, it) }
        outState.putString(STATE_OPEN, openId)
    }

    private fun load() {
        loadClips()
        loadBookmarks()
    }

    private fun retry() {
        if (showBookmarks) {
            bookmarksError = null
            loadBookmarks()
        } else {
            clipsError = null
            clipsLoaded = false
            loadClips()
        }
        render()
    }

    private fun loadClips() {
        loadingClips?.cancel()
        loadingClips = lifecycleScope.launch {
            reload()
            try {
                container.clips.refresh()
                clipsError = null
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                clipsError = e.readable()
            }
            clipsLoaded = true
            // Read again: something may have been removed while the server answered.
            reload()
        }
    }

    private suspend fun reload() {
        clips = container.clips.cached()
        render()
    }

    private fun loadBookmarks() {
        loadingBookmarks?.cancel()
        loadingBookmarks = lifecycleScope.launch {
            lastChange?.join()
            try {
                bookmarks = container.suwayomiApi.bookmarks()
                bookmarksError = null
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                bookmarksError = e.readable()
            }
            render()
        }
    }

    /** Changes reach the server one after another, even if the screen goes away. */
    private fun change(block: suspend () -> Unit, done: suspend (Throwable?) -> Unit) {
        val previous = lastChange
        val job = container.appScope.async {
            previous?.join()
            runCatching { block() }.exceptionOrNull()
        }
        lastChange = job
        lifecycleScope.launch { done(job.await()) }
    }

    private fun remove(clip: Clip) {
        val repository = container.clips
        removed.add(clip.id)
        openId = null
        render()
        binding.notice.show(
            getString(R.string.clips_removed),
            actionLabel = getString(R.string.action_undo),
            onAction = { restore(clip) },
            autoHide = true,
        )
        change({
            try {
                repository.remove(clip)
            } catch (e: Exception) {
                removed.remove(clip.id)
                throw e
            }
        }) { error ->
            if (error != null) {
                binding.notice.show(getString(R.string.clips_remove_failed, error.readable()), autoHide = true)
            }
            reload()
        }
    }

    private fun restore(clip: Clip) {
        val repository = container.clips
        removed.remove(clip.id)
        render()
        change({ repository.restore(clip) }) { error ->
            if (error != null) {
                binding.notice.show(getString(R.string.clips_restore_failed, error.readable()), autoHide = true)
            }
            reload()
        }
    }

    private fun toggle(chapter: BookmarkedChapter) {
        val api = container.suwayomiApi
        val id = chapter.id
        val marked = bookmarks?.firstOrNull { it.id == id }?.isBookmarked ?: return
        val wanted = !marked
        // An answer on its way would not know of this change.
        loadingBookmarks?.cancel()
        confirmed.getOrPut(id) { marked }
        val turn = ++toggles
        latestToggle[id] = turn
        mark(id, wanted)
        change({ api.updateChapters(listOf(id), isBookmarked = wanted) }) { error ->
            if (error == null) {
                confirmed[id] = wanted
            } else {
                if (latestToggle[id] == turn) mark(id, confirmed.getValue(id))
                binding.notice.show(getString(R.string.bookmarks_failed, error.readable()), autoHide = true)
            }
        }
    }

    private fun mark(id: Int, marked: Boolean) {
        bookmarks = bookmarks?.map { if (it.id == id) it.copy(isBookmarked = marked) else it }
        render()
    }

    private fun select(bookmarks: Boolean) {
        if (showBookmarks == bookmarks) return
        showBookmarks = bookmarks
        render()
    }

    private fun openManga(manga: ChapterManga) {
        val cover = container.suwayomiApi.resolveUrl(manga.cover)
        startActivity(MangaDetailActivity.createIntent(this, manga.id, manga.title, cover))
    }

    private fun render() {
        val alive = clips.filter { it.id !in removed }
        val mangas = alive.groupBy { it.mangaId }.values.sortedByDescending { it.size }
        val active = filter?.takeIf { id -> mangas.size > 1 && mangas.any { it.first().mangaId == id } }
        val shown = if (active == null) alive else alive.filter { it.mangaId == active }

        showTab(header.tabClips, R.string.clips_title, alive.size.takeIf { clipsLoaded || clips.isNotEmpty() }, !showBookmarks)
        showTab(header.tabBookmarks, R.string.bookmarks_title, bookmarks?.count { it.isBookmarked }, showBookmarks)
        showChips(mangas, alive.size, active)
        // The wall needs the width of the list, and either tab its answer.
        val complete = binding.list.width > 0 &&
            if (showBookmarks) bookmarks != null || bookmarksError != null else clipsLoaded || clips.isNotEmpty()
        adapter.submitList(if (showBookmarks) bookmarkRows() else clipRows(shown)) {
            if (complete) adapter.stateRestorationPolicy = RecyclerView.Adapter.StateRestorationPolicy.ALLOW
        }
        showViewer(shown)
    }

    private fun clipRows(shown: List<Clip>): List<ClipsRow> {
        if (shown.isEmpty()) {
            val error = clipsError
            return listOf(
                when {
                    !clipsLoaded -> ClipsRow.Status(getString(R.string.clips_loading))
                    error != null -> ClipsRow.Status(getString(R.string.clips_failed, error), retry = true)
                    else -> ClipsRow.Status(getString(R.string.clips_empty))
                },
            )
        }
        val width = binding.list.width
        val density = resources.displayMetrics.density
        return layoutWall(shown, width / density) { it.width.coerceAtLeast(1).toFloat() / it.height.coerceAtLeast(1) }
            .map { ClipsRow.Wall(it, width) }
    }

    private fun bookmarkRows(): List<ClipsRow> {
        val known = bookmarks
        if (known.isNullOrEmpty()) {
            val error = bookmarksError
            return listOf(
                when {
                    error != null -> ClipsRow.Status(getString(R.string.bookmarks_load_failed, error), retry = true)
                    known == null -> ClipsRow.Status(getString(R.string.bookmarks_loading))
                    else -> ClipsRow.Status(getString(R.string.bookmarks_empty))
                },
            )
        }
        return groupBookmarks(known).flatMap { group ->
            listOf(ClipsRow.Manga(group.manga)) + group.chapters.map { ClipsRow.Chapter(it) }
        }
    }

    private fun showTab(tab: TextView, name: Int, count: Int?, selected: Boolean) {
        val label = getString(name)
        val text = SpannableStringBuilder(label)
        if (count != null) {
            val start = text.length
            text.append(" $count")
            val flags = Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
            // The size first: the shift is measured with it.
            text.setSpan(RelativeSizeSpan(0.4f), start, text.length, flags)
            text.setSpan(Raised(), start, text.length, flags)
            text.setSpan(ForegroundColorSpan(getColor(R.color.text_muted)), start, text.length, flags)
        }
        if (tab.text.toString() != text.toString()) tab.text = text
        tab.setTextColor(getColor(if (selected) R.color.text_primary else R.color.edge))
        tab.isSelected = selected
        tab.contentDescription = if (count == null) label else "$label, $count"
    }

    private fun showChips(mangas: List<List<Clip>>, total: Int, active: Int?) {
        val visible = !showBookmarks && mangas.size > 1
        header.chipsScroll.visibility = if (visible) View.VISIBLE else View.GONE
        val state: List<Any?> = listOf(active, total) + mangas.map { Triple(it.first().mangaId, it.first().mangaTitle, it.size) }
        if (!visible || state == shownChips) return
        shownChips = state
        header.chips.removeAllViews()
        fun add(label: CharSequence, id: Int?) {
            val chip = RadioButton(this, null, 0, R.style.Chip).apply {
                text = label
                isChecked = id == active
                setOnClickListener {
                    filter = id
                    render()
                }
            }
            header.chips.addView(chip, ViewGroup.LayoutParams.WRAP_CONTENT, resources.getDimensionPixelSize(R.dimen.chip_height))
        }
        add(getString(R.string.clips_filter_all), null)
        mangas.forEach { group ->
            val label = SpannableStringBuilder(group.first().mangaTitle).append("  ")
            val start = label.length
            label.append(group.size.toString())
            label.setSpan(
                ForegroundColorSpan(getColor(R.color.text_muted)),
                start,
                label.length,
                Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
            )
            add(label, group.first().mangaId)
        }
    }

    private fun setUpViewer() {
        val viewer = binding.viewer
        pagerAdapter = ClipPagerAdapter(container.suwayomiApi::resolveUrl)
        viewer.pager.adapter = pagerAdapter
        viewer.pager.registerOnPageChangeCallback(object : ViewPager2.OnPageChangeCallback() {
            override fun onPageSelected(position: Int) {
                if (openId == null) return
                val clip = pagerAdapter.clips.getOrNull(position) ?: return
                openId = clip.id
                showInfo(clip)
            }
        })
        viewer.btnClose.setOnClickListener { close() }
        viewer.btnRead.setOnClickListener {
            val clip = openClip() ?: return@setOnClickListener
            startActivity(ReaderActivity.createIntent(this, clip.mangaId, clip.mangaTitle, clip.chapterId, page = clip.page))
        }
        viewer.btnDownload.setOnClickListener {
            val clip = openClip() ?: return@setOnClickListener
            if (download.compareAndSet(Download.Idle, Download.Busy)) {
                val app = applicationContext
                val container = container
                container.appScope.launch(Dispatchers.IO) { fetch(app, container, clip) }
            }
        }
        viewer.btnRemove.setOnClickListener { openClip()?.let(::remove) }
        onBackPressedDispatcher.addCallback(this, closeViewer)
    }

    private fun showDownload(state: Download) {
        val button = binding.viewer.btnDownload
        button.isEnabled = state == Download.Idle
        button.setText(if (state == Download.Idle) R.string.clips_download else R.string.clips_downloading)
        // Only one screen asks, even if another one is also showing.
        if (state is Download.Ready && download.compareAndSet(state, Download.Picking)) {
            try {
                createDocument.launch(state.name)
            } catch (e: ActivityNotFoundException) {
                ClipExport.tempFile(this).delete()
                download.value = Download.Idle
                Toast.makeText(this, getString(R.string.clips_download_failed, e.readable()), Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun openClip(): Clip? = pagerAdapter.clips.firstOrNull { it.id == openId }

    private fun close() {
        openId = null
        render()
    }

    private fun showViewer(shown: List<Clip>) {
        val index = shown.indexOfFirst { it.id == openId }
        // Gone from the list; after a rotation, it may just not have been read yet.
        if (index < 0 && (clipsLoaded || clips.isNotEmpty())) openId = null
        val open = index >= 0 && openId != null
        binding.viewer.root.visibility = if (open) View.VISIBLE else View.GONE
        binding.content.importantForAccessibility =
            if (open) View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS else View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
        binding.content.descendantFocusability =
            if (open) ViewGroup.FOCUS_BLOCK_DESCENDANTS else ViewGroup.FOCUS_AFTER_DESCENDANTS
        closeViewer.isEnabled = open
        if (!open) {
            if (pagerAdapter.itemCount > 0) pagerAdapter.submit(emptyList())
            return
        }
        if (pagerAdapter.clips != shown) {
            pagerAdapter.submit(shown)
            binding.viewer.pager.setCurrentItem(index, false)
        } else if (binding.viewer.pager.currentItem != index) {
            binding.viewer.pager.setCurrentItem(index, false)
        }
        showInfo(shown[index])
    }

    private fun showInfo(clip: Clip) {
        binding.viewer.title.text = clip.mangaTitle
        binding.viewer.place.text = getString(R.string.clips_place, clip.chapterName, clip.page + 1)
    }

    /** The small number at the top of a headline. */
    private class Raised : MetricAffectingSpan() {
        override fun updateDrawState(paint: TextPaint) = raise(paint)
        override fun updateMeasureState(paint: TextPaint) = raise(paint)

        private fun raise(paint: TextPaint) {
            paint.baselineShift -= (paint.textSize * 1.1f).toInt()
        }
    }

    private sealed interface Download {
        data object Idle : Download
        data object Busy : Download
        /** Fetched, waiting for a screen to ask where to save it. */
        data class Ready(val name: String) : Download
        data object Picking : Download
    }

    companion object {
        private const val STATE_BOOKMARKS = "bookmarks"
        private const val STATE_FILTER = "filter"
        private const val STATE_OPEN = "open"

        /** Removed clippings, and the last change sent: a rotation must not lose track of either. */
        private val removed: MutableSet<String> = ConcurrentHashMap.newKeySet()
        private var lastChange: Job? = null

        /** One at a time, also across a rotation: there is a single temporary file. */
        private val download = MutableStateFlow<Download>(Download.Idle)

        private suspend fun fetch(app: Context, container: AppContainer, clip: Clip) {
            val temp = ClipExport.tempFile(app)
            var next: Download = Download.Idle
            try {
                container.clips.copyImage(clip, temp)
                val format = ClipExport.formatOf(temp)
                val name = ClipExport.fileName(clip, format)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ClipExport.saveToGallery(app, temp, name, format)
                    toast(app, app.getString(R.string.clips_saved_gallery))
                } else {
                    next = Download.Ready(name)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                toast(app, app.getString(R.string.clips_download_failed, e.readable()))
            } finally {
                if (next == Download.Idle) temp.delete()
                download.value = next
            }
        }

        private suspend fun writePicked(app: Context, uri: Uri) {
            val temp = ClipExport.tempFile(app)
            try {
                ClipExport.writeDocument(app, temp, uri)
                toast(app, app.getString(R.string.clips_saved))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                toast(app, app.getString(R.string.clips_download_failed, e.readable()))
            } finally {
                temp.delete()
                download.value = Download.Idle
            }
        }

        private suspend fun toast(app: Context, text: String) = withContext(Dispatchers.Main) {
            Toast.makeText(app, text, Toast.LENGTH_LONG).show()
        }

        fun createIntent(context: Context): Intent = Intent(context, ClipsActivity::class.java)
    }
}
