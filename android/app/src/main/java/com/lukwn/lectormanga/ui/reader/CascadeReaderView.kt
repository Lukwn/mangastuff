package com.lukwn.lectormanga.ui.reader

import android.content.Context
import android.graphics.PointF
import android.graphics.Rect
import android.net.Uri
import android.util.AttributeSet
import android.view.GestureDetector
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import coil.dispose
import coil.load
import com.davemorrissey.labs.subscaleview.ImageSource
import com.davemorrissey.labs.subscaleview.SubsamplingScaleImageView
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.prefs.TapZones
import com.lukwn.lectormanga.databinding.ItemReaderCascadePageBinding
import com.lukwn.lectormanga.ui.reader.clipping.ScreenRect
import com.lukwn.lectormanga.ui.reader.clipping.Size
import java.io.File
import kotlin.math.abs
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/**
 * Vertical continuous webtoon reader built on [RecyclerView] + tiled
 * [SubsamplingScaleImageView] so tall strips render crisply on 2 GB RAM / Mali-T830
 * GPUs without exceeding the 4096 px OpenGL texture limit.
 */
class CascadeReaderView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : FrameLayout(context, attrs) {

    private val recycler = RecyclerView(context)
    private val layoutManager = LinearLayoutManager(context, RecyclerView.VERTICAL, false)
    private var adapter: CascadeAdapter? = null
    private var pageSource: ReaderPageSource? = null
    private var scope: CoroutineScope? = null
    private var preloadAhead: Int = 3
    private var tapZones: TapZones = TapZones.NORMAL
    private var pageTransitions: Boolean = true
    private var gapPx: Int = 0
    private var currentReportedPage = -1
    private var end = ChapterEnd(null, null, 0)
    /** Where a finger came down on the very end of a list at rest; null for any other gesture. */
    private var pullFrom: PointF? = null

    var onPageChanged: ((Int) -> Unit)? = null
    var onToggleHud: (() -> Unit)? = null
    var onNextChapter: (() -> Unit)? = null
    var onBackToManga: (() -> Unit)? = null
    var onFinish: (() -> Unit)? = null

    /** With the point of the reader that was held; true if it is taken. */
    var onLongPress: ((x: Float, y: Float) -> Boolean)? = null

    init {
        setBackgroundColor(0xFF000000.toInt())
        recycler.layoutManager = layoutManager
        recycler.setItemViewCacheSize(2)
        recycler.itemAnimator = null
        recycler.overScrollMode = View.OVER_SCROLL_NEVER
        recycler.addItemDecoration(object : RecyclerView.ItemDecoration() {
            override fun getItemOffsets(
                outRect: Rect,
                view: View,
                parent: RecyclerView,
                state: RecyclerView.State,
            ) {
                val pos = parent.getChildAdapterPosition(view)
                val count = pageSource?.pageCount ?: 0
                outRect.bottom = if (gapPx > 0 && pos in 0 until (count - 1)) gapPx else 0
            }
        })
        addView(recycler, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))

        recycler.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrolled(rv: RecyclerView, dx: Int, dy: Int) {
                reportCurrentPage()
            }
        })
    }

    private var scrollingOnTouch = false

    private val tapDetector = GestureDetector(
        context,
        object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent): Boolean {
                scrollingOnTouch = recycler.scrollState != RecyclerView.SCROLL_STATE_IDLE
                return true
            }

            override fun onSingleTapUp(e: MotionEvent): Boolean {
                // A tap that stops the scroll is only that, and buttons already do their own thing.
                if (!scrollingOnTouch && !recycler.hasButtonAt(e.rawX.toInt(), e.rawY.toInt())) handleTap(e.x)
                return true
            }
        },
    )

    private val longPress = PageLongPress(
        host = this,
        isScrolling = { recycler.scrollState != RecyclerView.SCROLL_STATE_IDLE },
        accept = { x, y -> onLongPress?.invoke(x, y) == true },
        cancelChildren = ::cancelChildren,
    )

    private fun cancelChildren(event: MotionEvent) {
        super.dispatchTouchEvent(event)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        val adapter = adapter
        // Before the list is laid out again, while the pages are still where they were.
        if (adapter != null && width > 0 && width != adapter.pageWidth) {
            resizePages(adapter, width, MeasureSpec.getSize(heightMeasureSpec))
        }
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    /** New heights without loading anything again, keeping what is on the line of the current page. */
    private fun resizePages(adapter: CascadeAdapter, width: Int, height: Int) {
        val oldLine = (recycler.height * READING_LINE).toInt()
        val anchor = (0 until recycler.childCount)
            .map { recycler.getChildAt(it) }
            .firstOrNull { recycler.height > 0 && it.top <= oldLine && it.bottom > oldLine }
        val position = anchor?.let { recycler.getChildAdapterPosition(it) } ?: RecyclerView.NO_POSITION
        adapter.pageWidth = width
        adapter.notifyItemRangeChanged(0, adapter.itemCount, WIDTH_CHANGED)
        if (anchor == null || position == RecyclerView.NO_POSITION) return
        val fraction = (oldLine - anchor.top) / anchor.height.toFloat()
        val source = pageSource ?: return
        val newHeight = if (position < source.pageCount) {
            pageHeight(width, source.getCachedSize(position))
        } else {
            maxOf(height, anchor.minimumHeight)
        }
        val offset = (height * READING_LINE).toInt() - (fraction * newHeight).toInt()
        layoutManager.scrollToPositionWithOffset(position, offset)
    }

    fun pagesOnScreen(): List<ReaderPageOnScreen> {
        val source = pageSource ?: return emptyList()
        return (0 until recycler.childCount).mapNotNull { i ->
            val child = recycler.getChildAt(i)
            val holder = recycler.getChildViewHolder(child) as? PageVH ?: return@mapNotNull null
            val file = holder.file?.takeIf { it.exists() } ?: return@mapNotNull null
            val size = source.getCachedSize(holder.index) ?: return@mapNotNull null
            if (child.bottom <= 0 || child.top >= height) return@mapNotNull null
            ReaderPageOnScreen(
                index = holder.index,
                file = file,
                rect = ScreenRect(child.left.toFloat(), child.top.toFloat(), child.width.toFloat(), child.height.toFloat()),
                natural = Size(size.width.toFloat(), size.height.toFloat()),
                cascade = true,
            )
        }
    }

    /**
     * Taps are read here because the page images ask their parents not to intercept their touches:
     * a listener in the list never got to see the finger being lifted.
     */
    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (longPress.onTouch(ev)) {
            pullFrom = null
            return true
        }
        tapDetector.onTouchEvent(ev)
        if (pulledPastEnd(ev)) {
            // Cancelled rather than lifted: nothing under the finger is clicked or flung as well.
            val cancel = MotionEvent.obtain(ev)
            cancel.action = MotionEvent.ACTION_CANCEL
            cancelChildren(cancel)
            cancel.recycle()
            goOn()
            return true
        }
        return super.dispatchTouchEvent(ev)
    }

    /** A new drag up from the very end asks for more; one that only gets there does not. */
    private fun pulledPastEnd(ev: MotionEvent): Boolean {
        when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN -> pullFrom =
                if (recycler.scrollState == RecyclerView.SCROLL_STATE_IDLE && isAtEnd()) PointF(ev.x, ev.y) else null
            MotionEvent.ACTION_POINTER_DOWN, MotionEvent.ACTION_CANCEL -> pullFrom = null
            MotionEvent.ACTION_UP -> {
                val from = pullFrom ?: return false
                pullFrom = null
                val up = from.y - ev.y
                return up >= PULL_DP * resources.displayMetrics.density &&
                    up > 1.5f * abs(ev.x - from.x) && isAtEnd() && (end.leaves || end.next != null)
            }
        }
        return false
    }

    private fun isAtEnd(): Boolean {
        val adapter = adapter ?: return false
        return layoutManager.findLastVisibleItemPosition() == adapter.itemCount - 1 &&
            !recycler.canScrollVertically(1)
    }

    /** What the end panel offers, asked for by going past it. */
    private fun goOn() {
        if (end.leaves) onFinish?.invoke() else if (end.next != null) onNextChapter?.invoke()
    }

    fun bind(
        source: ReaderPageSource,
        coroutineScope: CoroutineScope,
        initialPage: Int,
        preloadAhead: Int,
        tapZones: TapZones,
        pageTransitions: Boolean,
        cascadeGapDp: Int,
        backgroundColor: Int,
        end: ChapterEnd,
    ) {
        this.pageSource = source
        this.scope = coroutineScope
        this.preloadAhead = preloadAhead
        this.tapZones = tapZones
        this.pageTransitions = pageTransitions
        this.end = end
        this.gapPx = (cascadeGapDp * resources.displayMetrics.density).toInt().coerceAtLeast(0)
        setBackgroundColor(backgroundColor)
        this.currentReportedPage = -1

        val cascadeAdapter = CascadeAdapter(
            source = source,
            scope = coroutineScope,
            end = end,
            onNext = { onNextChapter?.invoke() },
            onBack = { onBackToManga?.invoke() },
            onFinish = { onFinish?.invoke() },
            pageWidth = recycler.width.takeIf { it > 0 } ?: resources.displayMetrics.widthPixels,
        )
        this.adapter = cascadeAdapter
        recycler.adapter = cascadeAdapter

        val safePage = initialPage.coerceIn(0, (source.pageCount - 1).coerceAtLeast(0))
        recycler.post {
            layoutManager.scrollToPositionWithOffset(safePage, 0)
            currentReportedPage = safePage
            onPageChanged?.invoke(safePage)
            preloadAround(safePage)
        }
    }

    /** What the end panel says, which may be known after it is on screen. */
    fun setEnd(end: ChapterEnd) {
        this.end = end
        val adapter = adapter ?: return
        adapter.end = end
        adapter.notifyItemChanged(adapter.itemCount - 1)
    }

    fun goToPage(pageIndex: Int) {
        val source = pageSource ?: return
        val target = pageIndex.coerceIn(0, (source.pageCount - 1).coerceAtLeast(0))
        layoutManager.scrollToPositionWithOffset(target, 0)
        currentReportedPage = target
        onPageChanged?.invoke(target)
        preloadAround(target)
    }

    /** With [held], a key kept down: it does not run through the chapters. */
    fun step(direction: Int, held: Boolean = false) {
        if (direction > 0 && isAtEnd()) {
            if (!held) goOn()
            return
        }
        val distance = (height * 0.85f).toInt() * if (direction >= 0) 1 else -1
        if (pageTransitions) {
            recycler.smoothScrollBy(0, distance)
        } else {
            recycler.scrollBy(0, distance)
        }
    }

    fun updateSettings(
        preloadAhead: Int,
        tapZones: TapZones,
        pageTransitions: Boolean,
        cascadeGapDp: Int,
        backgroundColor: Int,
    ) {
        this.preloadAhead = preloadAhead
        this.tapZones = tapZones
        this.pageTransitions = pageTransitions
        setBackgroundColor(backgroundColor)
        val newGapPx = (cascadeGapDp * resources.displayMetrics.density).toInt().coerceAtLeast(0)
        if (newGapPx != gapPx) {
            gapPx = newGapPx
            recycler.invalidateItemDecorations()
        }
    }

    private fun handleTap(x: Float) {
        if (tapZones == TapZones.DISABLED || width <= 0) {
            onToggleHud?.invoke()
            return
        }
        val ratio = x / width.toFloat()
        when {
            ratio < 0.3f -> step(if (tapZones == TapZones.NORMAL) -1 else 1)
            ratio > 0.7f -> step(if (tapZones == TapZones.NORMAL) 1 else -1)
            else -> onToggleHud?.invoke()
        }
    }

    private fun reportCurrentPage() {
        val source = pageSource ?: return
        val count = source.pageCount
        if (count <= 0) return

        val lineY = (recycler.height * READING_LINE).toInt()
        var active = layoutManager.findFirstVisibleItemPosition()
        if (active == RecyclerView.NO_POSITION) return

        val lastVisible = layoutManager.findLastVisibleItemPosition()
        for (pos in active..lastVisible) {
            val child = layoutManager.findViewByPosition(pos) ?: continue
            if (child.top <= lineY && child.bottom >= lineY) {
                active = pos
                break
            }
        }
        // End panel counts as last page so jumping to the bottom marks the chapter read.
        val pageIndex = active.coerceIn(0, count - 1)
        if (pageIndex != currentReportedPage) {
            currentReportedPage = pageIndex
            onPageChanged?.invoke(pageIndex)
            preloadAround(pageIndex)
        }
    }

    private fun preloadAround(center: Int) {
        val source = pageSource ?: return
        val sc = scope ?: return
        source.evictOutsideWindow(center, behind = 2, ahead = preloadAhead + 2)
        val end = (center + preloadAhead).coerceAtMost(source.pageCount - 1)
        for (i in center..end) {
            if (source.getReadyFile(i) == null) {
                sc.launch {
                    try {
                        source.loadPage(i)
                    } catch (e: CancellationException) {
                        throw e
                    } catch (_: Exception) {
                        // Shown, with a way to retry, by the page itself.
                    }
                }
            }
        }
    }

    private class CascadeAdapter(
        private val source: ReaderPageSource,
        private val scope: CoroutineScope,
        var end: ChapterEnd,
        private val onNext: () -> Unit,
        private val onBack: () -> Unit,
        private val onFinish: () -> Unit,
        var pageWidth: Int,
    ) : RecyclerView.Adapter<RecyclerView.ViewHolder>() {

        override fun getItemCount(): Int = source.pageCount + 1

        override fun getItemViewType(position: Int): Int =
            if (position < source.pageCount) TYPE_PAGE else TYPE_END

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
            val inflater = LayoutInflater.from(parent.context)
            return if (viewType == TYPE_PAGE) {
                PageVH(ItemReaderCascadePageBinding.inflate(inflater, parent, false)) { pageWidth }
            } else {
                ChapterEndHolder(parent)
            }
        }

        override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
            if (holder is PageVH) {
                holder.bind(position, source, scope)
            } else if (holder is ChapterEndHolder) {
                holder.bind(end, onNext, onBack, onFinish)
            }
        }

        override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int, payloads: MutableList<Any>) {
            if (holder is PageVH && payloads.isNotEmpty()) {
                holder.resize(source)
            } else {
                super.onBindViewHolder(holder, position, payloads)
            }
        }

        override fun onViewRecycled(holder: RecyclerView.ViewHolder) {
            if (holder is PageVH) holder.recycle()
        }

        companion object {
            private const val TYPE_PAGE = 0
            private const val TYPE_END = 1
        }
    }

    private class PageVH(
        private val binding: ItemReaderCascadePageBinding,
        private val pageWidth: () -> Int,
    ) : RecyclerView.ViewHolder(binding.root) {
        private var loadJob: Job? = null
        private var boundIndex: Int = -1
        val index: Int get() = boundIndex
        /** Whatever arrives for an older attempt is ignored. */
        private var attempt = 0

        /** Set once the page has arrived. */
        var file: File? = null
            private set

        init {
            // The image view keeps its scale when its width changes.
            binding.ssiv.addOnLayoutChangeListener { _, left, _, right, _, oldLeft, _, oldRight, _ ->
                if (right - left != oldRight - oldLeft && binding.ssiv.isReady) fillWidth(right - left)
            }
        }

        private fun fillWidth(width: Int) {
            val ssiv = binding.ssiv
            val sWidth = ssiv.sWidth
            val sHeight = ssiv.sHeight
            if (width <= 0 || sWidth <= 0 || sHeight <= 0) return
            val scale = width.toFloat() / sWidth
            ssiv.minScale = scale
            ssiv.maxScale = scale
            ssiv.setScaleAndCenter(scale, PointF(sWidth / 2f, sHeight / 2f))
        }

        fun resize(source: ReaderPageSource) {
            if (boundIndex >= 0) applyHeight(source.getCachedSize(boundIndex))
        }

        fun bind(index: Int, source: ReaderPageSource, scope: CoroutineScope) {
            recycle()
            boundIndex = index
            val mine = attempt
            fun isCurrent() = attempt == mine

            fun fail() {
                file = null
                binding.spinner.visibility = View.GONE
                binding.ssiv.visibility = View.GONE
                binding.fallbackImage.visibility = View.GONE
                binding.pageError.pageErrorText.text =
                    itemView.context.getString(R.string.reader_page_error, index + 1)
                binding.pageError.btnPageRetry.setOnClickListener { bind(index, source, scope) }
                binding.pageError.root.visibility = View.VISIBLE
            }

            applyHeight(source.getCachedSize(index))

            binding.ssiv.visibility = View.GONE
            binding.fallbackImage.visibility = View.GONE
            binding.pageError.root.visibility = View.GONE
            binding.spinner.visibility = View.VISIBLE

            val ssiv = binding.ssiv
            ssiv.isZoomEnabled = false
            ssiv.isPanEnabled = false
            ssiv.isQuickScaleEnabled = false
            ssiv.setMinimumScaleType(SubsamplingScaleImageView.SCALE_TYPE_CUSTOM)

            loadJob = scope.launch {
                val loaded = try {
                    source.loadPage(index)
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    if (isCurrent()) fail()
                    return@launch
                }
                if (!isCurrent()) return@launch
                file = loaded
                source.getCachedSize(index)?.let { applyHeight(it) }
                binding.spinner.visibility = View.GONE
                ssiv.visibility = View.VISIBLE
                ssiv.setOnImageEventListener(object : SubsamplingScaleImageView.DefaultOnImageEventListener() {
                    override fun onReady() {
                        if (!isCurrent() || ssiv.sWidth <= 0 || ssiv.sHeight <= 0) return
                        applyHeight(PageSize(ssiv.sWidth, ssiv.sHeight))
                        fillWidth(pageWidth())
                    }

                    override fun onImageLoadError(e: Exception?) {
                        if (!isCurrent()) return
                        // Fallback for animated GIFs or unsupported formats.
                        ssiv.visibility = View.GONE
                        binding.fallbackImage.visibility = View.VISIBLE
                        binding.fallbackImage.load(loaded) {
                            listener(onError = { _, _ ->
                                if (isCurrent()) {
                                    source.forget(index)
                                    fail()
                                }
                            })
                        }
                    }
                })
                ssiv.setImage(ImageSource.uri(Uri.fromFile(loaded)))
            }
        }

        private fun applyHeight(size: PageSize?) {
            val targetHeight = pageHeight(pageWidth(), size)
            val lp = binding.pageContainer.layoutParams
            if (lp.height != targetHeight) {
                lp.height = targetHeight
                binding.pageContainer.layoutParams = lp
            }
        }

        fun recycle() {
            attempt++
            loadJob?.cancel()
            loadJob = null
            boundIndex = -1
            file = null
            binding.ssiv.recycle()
            binding.fallbackImage.dispose()
            binding.fallbackImage.setImageDrawable(null)
        }
    }

    private companion object {
        /** Where the current page is read, as a part of the height. */
        const val READING_LINE = 0.45f
        const val WIDTH_CHANGED = "width"
        /** How far up a pull from the end has to go. */
        const val PULL_DP = 72

        /** Until a page arrives its size is a guess. */
        fun pageHeight(width: Int, size: PageSize?): Int {
            val page = size ?: PageSize(720, 1040)
            return (width * (page.height.toFloat() / page.width.coerceAtLeast(1))).toInt().coerceAtLeast(200)
        }
    }
}
