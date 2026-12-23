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
import android.widget.ProgressBar
import androidx.recyclerview.widget.RecyclerView
import androidx.viewpager2.widget.ViewPager2
import coil.load
import com.davemorrissey.labs.subscaleview.ImageSource
import com.davemorrissey.labs.subscaleview.SubsamplingScaleImageView
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.prefs.PageFit
import com.lukwn.lectormanga.data.prefs.ReadingDirection
import com.lukwn.lectormanga.data.prefs.TapZones
import com.lukwn.lectormanga.databinding.ItemReaderPagedDoubleBinding
import com.lukwn.lectormanga.databinding.ItemReaderPagedSingleBinding
import com.lukwn.lectormanga.ui.reader.clipping.ScreenRect
import com.lukwn.lectormanga.ui.reader.clipping.Size
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/**
 * Single & Double-page reader built on [ViewPager2] + [SubsamplingScaleImageView].
 * Supports LTR and RTL (right-to-left native swipe direction), pinch-to-zoom, double-tap
 * zoom, configurable page fit, single cover offset, and landscape solo detection.
 */
class PagedReaderView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : FrameLayout(context, attrs) {

    private val pager = ViewPager2(context)
    private var pageSource: ReaderPageSource? = null
    private var scope: CoroutineScope? = null
    private var doublePage = false
    private var direction = ReadingDirection.RTL
    private var pageFit = PageFit.FIT_SCREEN
    private var singleCover = true
    private var preloadAhead = 3
    private var tapZones = TapZones.NORMAL
    private var pageTransitions = true
    private var end = ChapterEnd(null, null, 0)

    private var spreads: List<Spread> = emptyList()
    private var currentSpreadIndex = 0
    private var adapter: PagedAdapter? = null

    var onSpreadChanged: ((pageIndex: Int, label: String) -> Unit)? = null
    var onToggleHud: (() -> Unit)? = null
    var onNextChapter: (() -> Unit)? = null
    var onPrevChapter: (() -> Unit)? = null
    var onBackToManga: (() -> Unit)? = null
    /** Passing the last page of a finished series. */
    var onFinish: (() -> Unit)? = null

    /** With the point of the reader that was held; true if it is taken. */
    var onLongPress: ((x: Float, y: Float) -> Boolean)? = null

    private val longPress = PageLongPress(
        host = this,
        isScrolling = { pager.scrollState != ViewPager2.SCROLL_STATE_IDLE },
        accept = { x, y -> onLongPress?.invoke(x, y) == true },
        cancelChildren = ::cancelChildren,
    )

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean =
        longPress.onTouch(ev) || super.dispatchTouchEvent(ev)

    private fun cancelChildren(event: MotionEvent) {
        super.dispatchTouchEvent(event)
    }

    /** The pages of the spread in view; none on the end panel. */
    fun pagesOnScreen(): List<ReaderPageOnScreen> {
        val source = pageSource ?: return emptyList()
        val list = pager.getChildAt(0) as RecyclerView
        val slots = when (val holder = list.findViewHolderForAdapterPosition(pager.currentItem)) {
            is SingleVH -> holder.slots
            is DoubleVH -> holder.slots
            else -> emptyList()
        }
        return slots.mapNotNull { onScreen(it, source) }
    }

    private fun onScreen(slot: Slot, source: ReaderPageSource): ReaderPageOnScreen? {
        val file = slot.file?.takeIf { it.exists() } ?: return null
        val size = source.getCachedSize(slot.index)
        val view: View
        val natural: Size
        val picture: ScreenRect
        when {
            slot.fallback.visibility == View.VISIBLE -> {
                view = slot.fallback
                natural = Size(size?.width?.toFloat() ?: return null, size.height.toFloat())
                // Drawn with fitCenter.
                val scale = minOf(view.width / natural.width, view.height / natural.height)
                val width = natural.width * scale
                val height = natural.height * scale
                picture = ScreenRect((view.width - width) / 2, (view.height - height) / 2, width, height)
            }
            slot.ssiv.visibility == View.VISIBLE && slot.ssiv.isReady -> {
                view = slot.ssiv
                natural = Size(slot.ssiv.sWidth.toFloat(), slot.ssiv.sHeight.toFloat())
                // Follows zoom and pan.
                val start = slot.ssiv.sourceToViewCoord(0f, 0f) ?: return null
                val end = slot.ssiv.sourceToViewCoord(natural.width, natural.height) ?: return null
                picture = ScreenRect(start.x, start.y, end.x - start.x, end.y - start.y)
            }
            else -> return null
        }
        if (picture.width <= 0f || picture.height <= 0f) return null
        val bounds = Rect(0, 0, view.width, view.height)
        offsetDescendantRectToMyCoords(view, bounds)
        return ReaderPageOnScreen(
            index = slot.index,
            file = file,
            rect = picture.copy(left = picture.left + bounds.left, top = picture.top + bounds.top),
            natural = natural,
            cascade = false,
        )
    }

    init {
        setBackgroundColor(0xFF000000.toInt())
        pager.offscreenPageLimit = 1
        addView(pager, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))

        pager.registerOnPageChangeCallback(object : ViewPager2.OnPageChangeCallback() {
            override fun onPageSelected(position: Int) {
                currentSpreadIndex = position
                notifyCurrentSpread()
                preloadAroundSpread(position)
            }

            override fun onPageScrollStateChanged(state: Int) {
                if (state != ViewPager2.SCROLL_STATE_IDLE || !end.finished) return
                if (spreads.getOrNull(pager.currentItem)?.isEndPanel != true) return
                // Not from inside the callback of the scroll.
                pager.post { finishSeries() }
            }
        })
    }

    fun bind(
        source: ReaderPageSource,
        coroutineScope: CoroutineScope,
        initialPage: Int,
        doublePage: Boolean,
        direction: ReadingDirection,
        fit: PageFit,
        singleCover: Boolean,
        preloadAhead: Int,
        tapZones: TapZones,
        pageTransitions: Boolean,
        backgroundColor: Int,
        end: ChapterEnd,
    ) {
        this.pageSource = source
        this.scope = coroutineScope
        this.doublePage = doublePage
        this.direction = direction
        this.pageFit = fit
        this.singleCover = singleCover
        this.preloadAhead = preloadAhead
        this.tapZones = tapZones
        this.pageTransitions = pageTransitions
        this.end = end
        setBackgroundColor(backgroundColor)

        pager.layoutDirection = if (direction == ReadingDirection.RTL) {
            View.LAYOUT_DIRECTION_RTL
        } else {
            View.LAYOUT_DIRECTION_LTR
        }

        rebuildSpreads(targetPage = initialPage)
    }

    fun goToPage(pageIndex: Int) {
        val target = SpreadCalculator.spreadIndexForPage(spreads, pageIndex)
        pager.setCurrentItem(target, false)
        currentSpreadIndex = target
        notifyCurrentSpread()
        preloadAroundSpread(target)
    }

    /** What the end panel says, which may be known after it is on screen. */
    fun setEnd(end: ChapterEnd) {
        this.end = end
        val adapter = adapter ?: return
        adapter.end = end
        val panel = spreads.indexOfFirst { it.isEndPanel }
        if (panel >= 0) adapter.notifyItemChanged(panel)
    }

    /** Coming back shows the last page, not the panel that would leave again. */
    private fun finishSeries() {
        val last = spreads.indexOfLast { !it.isEndPanel }
        if (last >= 0 && spreads.getOrNull(pager.currentItem)?.isEndPanel == true) {
            pager.setCurrentItem(last, false)
        }
        onFinish?.invoke()
    }

    fun step(readingDelta: Int) {
        val next = currentSpreadIndex + readingDelta
        when {
            readingDelta > 0 && end.finished && spreads.getOrNull(next)?.isEndPanel != false -> finishSeries()
            next in spreads.indices -> pager.setCurrentItem(next, pageTransitions)
            next >= spreads.size && end.next != null -> onNextChapter?.invoke()
            next < 0 -> onPrevChapter?.invoke()
        }
    }

    fun updateSettings(
        direction: ReadingDirection,
        fit: PageFit,
        singleCover: Boolean,
        preloadAhead: Int,
        tapZones: TapZones,
        pageTransitions: Boolean,
        backgroundColor: Int,
    ) {
        val needsRebuild = this.direction != direction || this.pageFit != fit || this.singleCover != singleCover
        val currentPage = spreads.getOrNull(currentSpreadIndex)?.pageIndices?.firstOrNull() ?: 0
        this.direction = direction
        this.pageFit = fit
        this.singleCover = singleCover
        this.preloadAhead = preloadAhead
        this.tapZones = tapZones
        this.pageTransitions = pageTransitions
        setBackgroundColor(backgroundColor)
        if (needsRebuild) {
            pager.layoutDirection = if (direction == ReadingDirection.RTL) {
                View.LAYOUT_DIRECTION_RTL
            } else {
                View.LAYOUT_DIRECTION_LTR
            }
            rebuildSpreads(targetPage = currentPage)
        }
    }

    private fun rebuildSpreads(targetPage: Int) {
        val source = pageSource ?: return
        val sc = scope ?: return
        spreads = SpreadCalculator.buildSpreads(
            pageCount = source.pageCount,
            doublePage = doublePage,
            singleCover = singleCover,
            sizes = source.getAllSizes(),
        )
        val pagedAdapter = PagedAdapter(
            spreads = spreads,
            source = source,
            scope = sc,
            direction = direction,
            fit = pageFit,
            end = end,
            onTap = { x -> handleTap(x) },
            onNext = { onNextChapter?.invoke() },
            onBack = { onBackToManga?.invoke() },
            onFinish = { onFinish?.invoke() },
            onSizeMeasured = { /* Keep stable unless user switches spread */ },
        )
        this.adapter = pagedAdapter
        pager.adapter = pagedAdapter

        val idx = SpreadCalculator.spreadIndexForPage(spreads, targetPage)
        currentSpreadIndex = idx
        pager.setCurrentItem(idx, false)
        notifyCurrentSpread()
        preloadAroundSpread(idx)
    }

    private fun handleTap(x: Float) {
        if (tapZones == TapZones.DISABLED || width <= 0) {
            onToggleHud?.invoke()
            return
        }
        val ratio = x / width.toFloat()
        val leftDelta = if (direction == ReadingDirection.RTL) 1 else -1
        val rightDelta = -leftDelta
        val mult = if (tapZones == TapZones.NORMAL) 1 else -1
        when {
            ratio < 0.3f -> step(leftDelta * mult)
            ratio > 0.7f -> step(rightDelta * mult)
            else -> onToggleHud?.invoke()
        }
    }

    private fun notifyCurrentSpread() {
        val source = pageSource ?: return
        val spread = spreads.getOrNull(currentSpreadIndex) ?: return
        val progressPage = SpreadCalculator.progressPageForSpread(spread, source.pageCount)
        val label = SpreadCalculator.labelForSpread(spread, source.pageCount)
        onSpreadChanged?.invoke(progressPage, label)
    }

    private fun preloadAroundSpread(spreadIdx: Int) {
        val source = pageSource ?: return
        val sc = scope ?: return
        val centerPage = spreads.getOrNull(spreadIdx)?.pageIndices?.firstOrNull() ?: return
        source.evictOutsideWindow(centerPage, behind = 2, ahead = preloadAhead + 3)
        val end = (centerPage + preloadAhead).coerceAtMost(source.pageCount - 1)
        for (i in centerPage..end) {
            if (source.getReadyFile(i) == null) {
                sc.launch { runCatching { source.loadPage(i) } }
            }
        }
    }

    /** One page of a spread and the views that draw it. */
    private class Slot(val index: Int, val ssiv: SubsamplingScaleImageView, val fallback: ImageView) {
        var file: File? = null
    }

    private class PagedAdapter(
        private val spreads: List<Spread>,
        private val source: ReaderPageSource,
        private val scope: CoroutineScope,
        private val direction: ReadingDirection,
        private val fit: PageFit,
        var end: ChapterEnd,
        private val onTap: (Float) -> Unit,
        private val onNext: () -> Unit,
        private val onBack: () -> Unit,
        private val onFinish: () -> Unit,
        private val onSizeMeasured: () -> Unit,
    ) : RecyclerView.Adapter<RecyclerView.ViewHolder>() {

        override fun getItemCount(): Int = spreads.size

        override fun getItemViewType(position: Int): Int {
            val s = spreads[position]
            return when {
                s.isEndPanel -> TYPE_END
                s.pageIndices.size >= 2 -> TYPE_DOUBLE
                else -> TYPE_SINGLE
            }
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
            val inflater = LayoutInflater.from(parent.context)
            return when (viewType) {
                TYPE_END -> ChapterEndHolder(parent)
                TYPE_DOUBLE -> DoubleVH(ItemReaderPagedDoubleBinding.inflate(inflater, parent, false))
                else -> SingleVH(ItemReaderPagedSingleBinding.inflate(inflater, parent, false))
            }
        }

        override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
            val spread = spreads[position]
            when (holder) {
                is SingleVH -> holder.bind(spread.pageIndices.first(), source, scope, fit, onTap, onSizeMeasured)
                is DoubleVH -> holder.bind(spread.pageIndices, source, scope, direction, fit, onTap)
                is ChapterEndHolder -> holder.bind(end, onNext, onBack, onFinish)
            }
        }

        override fun onViewRecycled(holder: RecyclerView.ViewHolder) {
            when (holder) {
                is SingleVH -> holder.recycle()
                is DoubleVH -> holder.recycle()
            }
        }

        companion object {
            private const val TYPE_SINGLE = 0
            private const val TYPE_DOUBLE = 1
            private const val TYPE_END = 2
        }
    }

    private class SingleVH(
        private val binding: ItemReaderPagedSingleBinding,
    ) : RecyclerView.ViewHolder(binding.root) {
        private var loadJob: Job? = null
        private var boundIndex = -1
        var slots: List<Slot> = emptyList()
            private set

        fun bind(
            index: Int,
            source: ReaderPageSource,
            scope: CoroutineScope,
            fit: PageFit,
            onTap: (Float) -> Unit,
            onSizeMeasured: () -> Unit,
        ) {
            recycle()
            boundIndex = index
            attachTapDetector(binding.ssiv, binding.root, onTap)
            val slot = Slot(index, binding.ssiv, binding.fallbackImage)
            slots = listOf(slot)
            loadJob = loadIntoSlot(
                slot = slot,
                source = source,
                scope = scope,
                spinner = binding.spinner,
                fit = fit,
                isStillBound = { boundIndex == index },
                onReady = onSizeMeasured,
            )
        }

        fun recycle() {
            loadJob?.cancel()
            loadJob = null
            boundIndex = -1
            slots = emptyList()
            binding.ssiv.recycle()
            binding.fallbackImage.setImageDrawable(null)
        }
    }

    private class DoubleVH(
        private val binding: ItemReaderPagedDoubleBinding,
    ) : RecyclerView.ViewHolder(binding.root) {
        private var jobLeft: Job? = null
        private var jobRight: Job? = null
        private var key = -1
        var slots: List<Slot> = emptyList()
            private set

        fun bind(
            indices: List<Int>,
            source: ReaderPageSource,
            scope: CoroutineScope,
            direction: ReadingDirection,
            fit: PageFit,
            onTap: (Float) -> Unit,
        ) {
            recycle()
            val first = indices[0]
            val second = indices[1]
            key = first * 10000 + second
            val myKey = key

            // In RTL, the first page in reading order sits on the right side.
            val leftIdx = if (direction == ReadingDirection.RTL) second else first
            val rightIdx = if (direction == ReadingDirection.RTL) first else second

            attachTapDetector(binding.ssivLeft, binding.root, onTap)
            attachTapDetector(binding.ssivRight, binding.root, onTap)

            val left = Slot(leftIdx, binding.ssivLeft, binding.fallbackLeft)
            val right = Slot(rightIdx, binding.ssivRight, binding.fallbackRight)
            slots = listOf(left, right)
            jobLeft = loadIntoSlot(left, source, scope, binding.spinnerLeft, fit, { key == myKey }) {}
            jobRight = loadIntoSlot(right, source, scope, binding.spinnerRight, fit, { key == myKey }) {}
        }

        fun recycle() {
            jobLeft?.cancel()
            jobRight?.cancel()
            jobLeft = null
            jobRight = null
            key = -1
            slots = emptyList()
            binding.ssivLeft.recycle()
            binding.ssivRight.recycle()
            binding.fallbackLeft.setImageDrawable(null)
            binding.fallbackRight.setImageDrawable(null)
        }
    }

    companion object {
        private fun attachTapDetector(target: View, root: View, onTap: (Float) -> Unit) {
            val detector = GestureDetector(
                target.context,
                object : GestureDetector.SimpleOnGestureListener() {
                    override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                        val loc = IntArray(2)
                        val rootLoc = IntArray(2)
                        target.getLocationOnScreen(loc)
                        root.getLocationOnScreen(rootLoc)
                        onTap(e.rawX - rootLoc[0])
                        return true
                    }
                },
            )
            target.setOnTouchListener { _, event ->
                detector.onTouchEvent(event)
                false
            }
        }

        private fun loadIntoSlot(
            slot: Slot,
            source: ReaderPageSource,
            scope: CoroutineScope,
            spinner: ProgressBar,
            fit: PageFit,
            isStillBound: () -> Boolean,
            onReady: () -> Unit,
        ): Job {
            val index = slot.index
            val ssiv = slot.ssiv
            val fallback = slot.fallback
            ssiv.visibility = View.GONE
            fallback.visibility = View.GONE
            spinner.visibility = View.VISIBLE
            ssiv.isZoomEnabled = true
            ssiv.isPanEnabled = true
            ssiv.maxScale = 5f
            ssiv.setDoubleTapZoomScale(2.5f)
            ssiv.setMinimumScaleType(
                when (fit) {
                    PageFit.FIT_SCREEN -> SubsamplingScaleImageView.SCALE_TYPE_CENTER_INSIDE
                    PageFit.FIT_WIDTH, PageFit.FIT_HEIGHT -> SubsamplingScaleImageView.SCALE_TYPE_CUSTOM
                },
            )

            return scope.launch {
                val res = runCatching { source.loadPage(index) }
                if (!isStillBound()) return@launch
                res.onSuccess { file ->
                    slot.file = file
                    spinner.visibility = View.GONE
                    ssiv.visibility = View.VISIBLE
                    ssiv.setOnImageEventListener(object : SubsamplingScaleImageView.DefaultOnImageEventListener() {
                        override fun onReady() {
                            if (!isStillBound()) return
                            applyFitScale(ssiv, fit)
                            onReady()
                        }

                        override fun onImageLoadError(e: Exception?) {
                            if (!isStillBound()) return
                            ssiv.visibility = View.GONE
                            fallback.visibility = View.VISIBLE
                            fallback.load(file)
                        }
                    })
                    ssiv.setImage(ImageSource.uri(Uri.fromFile(file)))
                }.onFailure {
                    spinner.visibility = View.GONE
                }
            }
        }

        private fun applyFitScale(ssiv: SubsamplingScaleImageView, fit: PageFit) {
            val vw = ssiv.width.toFloat()
            val vh = ssiv.height.toFloat()
            val sw = ssiv.sWidth.toFloat()
            val sh = ssiv.sHeight.toFloat()
            if (vw <= 0f || vh <= 0f || sw <= 0f || sh <= 0f) return
            when (fit) {
                PageFit.FIT_WIDTH -> {
                    val scale = vw / sw
                    ssiv.minScale = minOf(scale, vh / sh)
                    ssiv.setScaleAndCenter(scale, PointF(sw / 2f, 0f))
                }
                PageFit.FIT_HEIGHT -> {
                    val scale = vh / sh
                    ssiv.minScale = minOf(scale, vw / sw)
                    ssiv.setScaleAndCenter(scale, PointF(sw / 2f, sh / 2f))
                }
                PageFit.FIT_SCREEN -> {
                    // Handled natively by SCALE_TYPE_CENTER_INSIDE.
                }
            }
        }
    }
}
