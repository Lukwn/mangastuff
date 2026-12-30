package com.lukwn.lectormanga.ui.reader

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.PointF
import android.graphics.Rect
import android.net.Uri
import android.util.AttributeSet
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.ProgressBar
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.RecyclerView
import androidx.viewpager2.widget.ViewPager2
import coil.dispose
import coil.load
import com.davemorrissey.labs.subscaleview.ImageSource
import com.davemorrissey.labs.subscaleview.SubsamplingScaleImageView
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.clips.Area
import com.lukwn.lectormanga.data.prefs.PageFit
import com.lukwn.lectormanga.data.prefs.ReadingDirection
import com.lukwn.lectormanga.data.prefs.TapZones
import com.lukwn.lectormanga.databinding.ItemReaderPagedDoubleBinding
import com.lukwn.lectormanga.databinding.ItemReaderPagedSingleBinding
import com.lukwn.lectormanga.databinding.PartPageErrorBinding
import com.lukwn.lectormanga.ui.reader.clipping.ScreenRect
import com.lukwn.lectormanga.ui.reader.clipping.Size
import com.lukwn.lectormanga.ui.reader.clipping.WHOLE_PAGE
import java.io.File
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.launch

/**
 * Single & Double-page reader built on [ViewPager2] + [SubsamplingScaleImageView].
 * Supports LTR and RTL (right-to-left native swipe direction), pinch-to-zoom, double-tap
 * zoom, configurable page fit, single cover offset, and landscape solo detection.
 * A wide page fitted to the screen can be read by halves (see [halfPageScale]).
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
    private var trimMargins = true
    private var zoomWide = true
    private var preloadAhead = 3
    private var tapZones = TapZones.NORMAL
    private var pageTransitions = true
    private var end = ChapterEnd(null, null, 0)

    private var spreads: List<Spread> = emptyList()
    private var currentSpreadIndex = 0
    private var adapter: PagedAdapter? = null
    /** A swipe past the end panel has already asked for the next chapter. */
    private var turnedOn = false
    /** The current page was reached from a later one. */
    private var cameBack = false
    private val zoomIn = Runnable { zoomIntoHalf() }

    var onSpreadChanged: ((pageIndex: Int, label: String) -> Unit)? = null
    var onToggleHud: (() -> Unit)? = null
    var onNextChapter: (() -> Unit)? = null
    var onPrevChapter: (() -> Unit)? = null
    var onBackToManga: (() -> Unit)? = null
    /** Passing the last page of a finished series, or of a series of the weekly issue. */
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
        val slots = when (val holder = list().findViewHolderForAdapterPosition(pager.currentItem)) {
            is SingleVH -> holder.slots
            is DoubleVH -> holder.slots
            else -> emptyList()
        }
        return slots.mapNotNull { onScreen(it, source) }
    }

    private fun list() = pager.getChildAt(0) as RecyclerView

    val isOnFirstSpread: Boolean get() = currentSpreadIndex == 0

    private fun onScreen(slot: Slot, source: ReaderPageSource): ReaderPageOnScreen? {
        val file = slot.file?.takeIf { it.exists() } ?: return null
        val size = source.getCachedSize(slot.index)
        val view: View
        val natural: Size
        val picture: ScreenRect
        var trim = WHOLE_PAGE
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
                trim = slot.trim
                // Of a trimmed page the image view only knows the part it shows, which starts at its origin.
                val shownWidth = slot.ssiv.sWidth.toFloat()
                val shownHeight = slot.ssiv.sHeight.toFloat()
                natural = if (trim == WHOLE_PAGE || size == null) {
                    Size(shownWidth, shownHeight)
                } else {
                    Size(size.width.toFloat(), size.height.toFloat())
                }
                // Follows zoom and pan.
                val start = slot.ssiv.sourceToViewCoord(0f, 0f) ?: return null
                val end = slot.ssiv.sourceToViewCoord(shownWidth, shownHeight) ?: return null
                val width = (end.x - start.x) / trim.width
                val height = (end.y - start.y) / trim.height
                picture = ScreenRect(start.x - trim.x * width, start.y - trim.y * height, width, height)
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
            trim = trim,
        )
    }

    init {
        setBackgroundColor(0xFF000000.toInt())
        pager.offscreenPageLimit = 1
        addView(pager, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        // Regrouping must not animate.
        list().itemAnimator = null

        pager.registerOnPageChangeCallback(object : ViewPager2.OnPageChangeCallback() {
            override fun onPageSelected(position: Int) {
                // The blank page after the end panel is not a place to be: the reader stays on the panel.
                if (regrouping || position >= spreads.size) return
                if (position != currentSpreadIndex) cameBack = position < currentSpreadIndex
                currentSpreadIndex = position
                notifyCurrentSpread()
                preloadAroundSpread(position)
                scheduleZoom()
            }

            override fun onPageScrollStateChanged(state: Int) {
                if (state != ViewPager2.SCROLL_STATE_IDLE) return
                if (pager.currentItem >= spreads.size) {
                    // Not from inside the callback of the scroll.
                    pager.post { turnToNextChapter() }
                    return
                }
                // What was measured during the swipe.
                scheduleRegroup()
                if (spreads.getOrNull(pager.currentItem)?.isEndPanel == false) scheduleZoom()
                if (!end.leaves) return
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
        trimMargins: Boolean,
        zoomWide: Boolean,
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
        this.trimMargins = trimMargins
        this.zoomWide = zoomWide
        this.preloadAhead = preloadAhead
        this.tapZones = tapZones
        this.pageTransitions = pageTransitions
        this.end = end
        turnedOn = false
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
        cameBack = false
        notifyCurrentSpread()
        preloadAroundSpread(target)
        scheduleZoom()
    }

    /** What the end panel says, which may be known after it is on screen. */
    fun setEnd(end: ChapterEnd) {
        this.end = end
        val adapter = adapter ?: return
        adapter.end = end
        val panel = spreads.indexOfFirst { it.isEndPanel }
        if (panel >= 0) adapter.notifyItemChanged(panel)
    }

    /** The end panel was swiped past, like any page. */
    private fun turnToNextChapter() {
        // Another way of leaving may have got there first and taken this view off the screen.
        if (turnedOn || !isAttachedToWindow || pager.currentItem < spreads.size) return
        turnedOn = true
        onNextChapter?.invoke()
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
        if (panToOtherHalf(readingDelta)) return
        val next = currentSpreadIndex + readingDelta
        when {
            readingDelta > 0 && end.leaves && spreads.getOrNull(next)?.isEndPanel != false -> finishSeries()
            next in spreads.indices -> pager.setCurrentItem(next, pageTransitions)
            next >= spreads.size && end.next != null -> onNextChapter?.invoke()
            next < 0 -> onPrevChapter?.invoke()
        }
    }

    fun updateSettings(
        direction: ReadingDirection,
        fit: PageFit,
        singleCover: Boolean,
        trimMargins: Boolean,
        zoomWide: Boolean,
        preloadAhead: Int,
        tapZones: TapZones,
        pageTransitions: Boolean,
        backgroundColor: Int,
    ) {
        val needsRebuild = this.direction != direction || this.pageFit != fit || this.singleCover != singleCover ||
            this.trimMargins != trimMargins || this.zoomWide != zoomWide
        // Null on the end panel.
        val currentPage = spreads.getOrNull(currentSpreadIndex)?.pageIndices?.firstOrNull()
        this.direction = direction
        this.pageFit = fit
        this.singleCover = singleCover
        this.trimMargins = trimMargins
        this.zoomWide = zoomWide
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

    private fun buildSpreads(source: ReaderPageSource) = SpreadCalculator.buildSpreads(
        pageCount = source.pageCount,
        doublePage = doublePage,
        singleCover = singleCover,
        sizes = source.getAllSizes(),
    )

    /** Shows [targetPage], or the end panel without one. */
    private fun rebuildSpreads(targetPage: Int?) {
        val source = pageSource ?: return
        val sc = scope ?: return
        spreads = buildSpreads(source)
        val pagedAdapter = PagedAdapter(
            spreads = spreads,
            source = source,
            scope = sc,
            direction = direction,
            fit = pageFit,
            trim = trimMargins,
            end = end,
            onTap = { x -> handleTap(x) },
            onNext = { onNextChapter?.invoke() },
            onBack = { onBackToManga?.invoke() },
            onFinish = { onFinish?.invoke() },
            onSizeMeasured = ::scheduleRegroup,
            onImageReady = ::scheduleZoom,
        )
        this.adapter = pagedAdapter
        pager.adapter = pagedAdapter

        val idx = targetPage?.let { SpreadCalculator.spreadIndexForPage(spreads, it) } ?: spreads.lastIndex
        currentSpreadIndex = idx
        pager.setCurrentItem(idx, false)
        cameBack = false
        notifyCurrentSpread()
        preloadAroundSpread(idx)
        scheduleZoom()
    }

    /** A wide page is seen whole for a moment first. */
    private fun scheduleZoom() {
        removeCallbacks(zoomIn)
        postDelayed(zoomIn, ZOOM_DELAY_MS)
    }

    /** The page in view, when it is one that may be read by halves. */
    private fun wideSlot(): Slot? {
        if (!zoomWide || pageFit != PageFit.FIT_SCREEN) return null
        val holder = list().findViewHolderForAdapterPosition(currentSpreadIndex) as? SingleVH ?: return null
        return holder.slots.firstOrNull()?.takeIf { it.ssiv.visibility == View.VISIBLE && it.ssiv.isReady }
    }

    private fun halfScale(ssiv: SubsamplingScaleImageView): Float? = halfPageScale(
        ssiv.width.toFloat(),
        ssiv.height.toFloat(),
        ssiv.sWidth.toFloat(),
        ssiv.sHeight.toFloat(),
        ssiv.maxScale,
    )

    private fun zoomIntoHalf() {
        if (pager.scrollState != ViewPager2.SCROLL_STATE_IDLE) return
        val slot = wideSlot() ?: return
        if (slot.halved) return
        val ssiv = slot.ssiv
        val scale = halfScale(ssiv) ?: return
        val whole = wholeScale(
            ssiv.width.toFloat(),
            ssiv.height.toFloat(),
            ssiv.sWidth.toFloat(),
            ssiv.sHeight.toFloat(),
        )
        // Zoomed by hand meanwhile.
        if (ssiv.scale > whole * 1.01f) return
        slot.halved = true
        showHalf(slot, scale, slot.side ?: if (cameBack) 1 else -1, ZOOM_IN_MS, animate = true)
    }

    /** [side] is in reading order: -1 the first half, 1 the last one. */
    private fun showHalf(slot: Slot, scale: Float, side: Int, duration: Long, animate: Boolean) {
        val ssiv = slot.ssiv
        slot.side = side
        val half = ssiv.width / scale / 2f
        val center = PointF(if (isAtLeft(side)) half else ssiv.sWidth - half, ssiv.sHeight / 2f)
        val animation = if (animate && ValueAnimator.areAnimatorsEnabled()) {
            ssiv.animateScaleAndCenter(scale, center)
        } else {
            null
        }
        if (animation == null) {
            ssiv.setScaleAndCenter(scale, center)
            slot.heading = 0
            return
        }
        animation
            .withDuration(duration)
            .withEasing(SubsamplingScaleImageView.EASE_IN_OUT_QUAD)
            // A touch must not leave it half way.
            .withInterruptible(false)
            .withOnAnimationEventListener(object : SubsamplingScaleImageView.OnAnimationEventListener {
                override fun onComplete() {
                    slot.heading = 0
                }

                override fun onInterruptedByUser() {
                    slot.heading = 0
                }

                override fun onInterruptedByNewAnim() {
                    slot.heading = 0
                }
            })
            .start()
        // After start(), which tells the previous animation it was interrupted.
        slot.heading = side
    }

    private fun isAtLeft(side: Int) = (side == 1) == (direction == ReadingDirection.RTL)

    /** True if the step was spent on the page in view. */
    private fun panToOtherHalf(delta: Int): Boolean {
        val slot = wideSlot() ?: return false
        if (!slot.halved) return false
        val ssiv = slot.ssiv
        val scale = halfScale(ssiv) ?: return false
        if (slot.heading == delta) return false
        if (slot.heading == 0) {
            // Whole again, or zoomed further by hand.
            if (abs(ssiv.scale - scale) > scale * 0.05f) return false
            val center = ssiv.center ?: return false
            val half = ssiv.width / ssiv.scale / 2f
            val left = if (isAtLeft(delta)) center.x - half else ssiv.sWidth - center.x - half
            if (left * ssiv.scale <= ssiv.width * 0.05f) return false
        }
        showHalf(slot, scale, delta, PAN_MS, animate = pageTransitions)
        return true
    }

    private var regrouping = false
    private val regroup = Runnable { regroupSpreads() }

    /** Several pages measured at once regroup only once. */
    private fun scheduleRegroup() {
        if (!doublePage) return
        removeCallbacks(regroup)
        post(regroup)
    }

    /** A page that turns out to be wide goes alone; the reader stays on the page being looked at. */
    private fun regroupSpreads() {
        val source = pageSource ?: return
        val adapter = adapter ?: return
        if (pager.scrollState != ViewPager2.SCROLL_STATE_IDLE || pager.currentItem >= spreads.size) return
        val grouped = buildSpreads(source)
        if (grouped == spreads) return
        val shown = spreads.getOrNull(currentSpreadIndex)
        val target = if (shown == null || shown.isEndPanel) {
            grouped.lastIndex
        } else {
            SpreadCalculator.spreadIndexForPage(grouped, shown.pageIndices.first())
        }
        spreads = grouped
        // The positions in between are not pages anyone is looking at.
        regrouping = true
        adapter.submit(grouped)
        currentSpreadIndex = target
        pager.setCurrentItem(target, false)
        list().scrollToPosition(target)
        regrouping = false
        notifyCurrentSpread()
        preloadAroundSpread(target)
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
            val trim = trimMargins && !source.hasMargins(i)
            if (source.getReadyFile(i) == null || trim) {
                sc.launch {
                    try {
                        source.loadPage(i)
                        scheduleRegroup()
                        // So that turning the page does not wait for it.
                        if (trim) source.marginsOf(i)
                    } catch (e: CancellationException) {
                        throw e
                    } catch (_: Exception) {
                        // Shown, with a way to retry, by the page itself.
                    }
                }
            }
        }
    }

    /** One page of a spread and the views that draw it. */
    private class Slot(
        val index: Int,
        val ssiv: SubsamplingScaleImageView,
        val fallback: ImageView,
        val spinner: ProgressBar,
        val error: PartPageErrorBinding,
    ) {
        var file: File? = null
        /** The part of the page the image view was given. */
        var trim = WHOLE_PAGE
        /** Zoomed into once already: a reader who zooms back out is left alone. */
        var halved = false
        /** Reading-order end last shown: -1 the first half, 1 the last one. */
        var side: Int? = null
        /** The side an animation is going to; 0 when still. */
        var heading = 0
        var job: Job? = null
        /** Whatever arrives for an older attempt is ignored. */
        var attempt = 0

        fun release() {
            attempt++
            job?.cancel()
            fallback.dispose()
            fallback.setImageDrawable(null)
            ssiv.recycle()
        }
    }

    private class PagedAdapter(
        private var spreads: List<Spread>,
        private val source: ReaderPageSource,
        private val scope: CoroutineScope,
        private val direction: ReadingDirection,
        private val fit: PageFit,
        private val trim: Boolean,
        end: ChapterEnd,
        private val onTap: (Float) -> Unit,
        private val onNext: () -> Unit,
        private val onBack: () -> Unit,
        private val onFinish: () -> Unit,
        private val onSizeMeasured: () -> Unit,
        private val onImageReady: () -> Unit,
    ) : RecyclerView.Adapter<RecyclerView.ViewHolder>() {

        var end: ChapterEnd = end
            set(value) {
                val had = hasNext
                field = value
                if (hasNext && !had) notifyItemInserted(spreads.size)
                if (had && !hasNext) notifyItemRemoved(spreads.size)
            }

        /**
         * A blank page after the end panel, so that it can be swiped past. It is not a spread:
         * when passing the last page leaves the manga, the panel itself does.
         */
        private val hasNext: Boolean get() = end.next != null && !end.leaves

        /** Spreads that stay the same are not bound again. */
        fun submit(grouped: List<Spread>) {
            val old = spreads
            val diff = DiffUtil.calculateDiff(object : DiffUtil.Callback() {
                override fun getOldListSize() = old.size
                override fun getNewListSize() = grouped.size
                override fun areItemsTheSame(oldItem: Int, newItem: Int) = old[oldItem] == grouped[newItem]
                override fun areContentsTheSame(oldItem: Int, newItem: Int) = true
            })
            spreads = grouped
            diff.dispatchUpdatesTo(this)
        }

        override fun getItemCount(): Int = spreads.size + if (hasNext) 1 else 0

        override fun getItemViewType(position: Int): Int {
            if (position >= spreads.size) return TYPE_NEXT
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
                TYPE_NEXT -> object : RecyclerView.ViewHolder(
                    View(parent.context).apply {
                        layoutParams = RecyclerView.LayoutParams(
                            RecyclerView.LayoutParams.MATCH_PARENT,
                            RecyclerView.LayoutParams.MATCH_PARENT,
                        )
                    },
                ) {}
                TYPE_DOUBLE -> DoubleVH(ItemReaderPagedDoubleBinding.inflate(inflater, parent, false))
                else -> SingleVH(ItemReaderPagedSingleBinding.inflate(inflater, parent, false))
            }
        }

        override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
            val spread = spreads.getOrNull(position) ?: return
            when (holder) {
                is SingleVH -> holder.bind(
                    spread.pageIndices.first(), source, scope, fit, trim, onTap, onSizeMeasured, onImageReady,
                )
                is DoubleVH ->
                    holder.bind(spread.pageIndices, source, scope, direction, fit, trim, onTap, onSizeMeasured)
                is ChapterEndHolder -> holder.bind(end, onNext, onBack, onFinish, onTap)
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
            private const val TYPE_NEXT = 3
        }
    }

    private class SingleVH(
        private val binding: ItemReaderPagedSingleBinding,
    ) : RecyclerView.ViewHolder(binding.root) {
        var slots: List<Slot> = emptyList()
            private set
        private var fit = PageFit.FIT_SCREEN
        private var onImageReady: () -> Unit = {}

        init {
            refitOnResize(binding.ssiv, { fit }) {
                // Turned: whole again, then into the same half.
                slots.forEach {
                    it.halved = false
                    it.heading = 0
                }
                onImageReady()
            }
        }

        fun bind(
            index: Int,
            source: ReaderPageSource,
            scope: CoroutineScope,
            fit: PageFit,
            trim: Boolean,
            onTap: (Float) -> Unit,
            onSizeMeasured: () -> Unit,
            onImageReady: () -> Unit,
        ) {
            recycle()
            this.fit = fit
            this.onImageReady = onImageReady
            attachTapDetector(binding.ssiv, binding.root, onTap, consumes = false)
            attachTapDetector(binding.root, binding.root, onTap, consumes = true)
            val slot = Slot(index, binding.ssiv, binding.fallbackImage, binding.spinner, binding.pageError)
            slots = listOf(slot)
            val margins: (suspend () -> Insets)? = if (trim) {
                { source.marginsOf(index) }
            } else {
                null
            }
            loadIntoSlot(slot, source, scope, fit, margins, onSizeMeasured, onImageReady)
        }

        fun recycle() {
            slots.forEach { it.release() }
            slots = emptyList()
        }
    }

    private class DoubleVH(
        private val binding: ItemReaderPagedDoubleBinding,
    ) : RecyclerView.ViewHolder(binding.root) {
        var slots: List<Slot> = emptyList()
            private set
        private var fit = PageFit.FIT_SCREEN
        /** For both pages at once, so that they are always cut alike. */
        private var pair: Deferred<Pair<Insets, Insets>>? = null

        init {
            refitOnResize(binding.ssivLeft, { fit })
            refitOnResize(binding.ssivRight, { fit })
        }

        fun bind(
            indices: List<Int>,
            source: ReaderPageSource,
            scope: CoroutineScope,
            direction: ReadingDirection,
            fit: PageFit,
            trim: Boolean,
            onTap: (Float) -> Unit,
            onSizeMeasured: () -> Unit,
        ) {
            recycle()
            this.fit = fit
            val first = indices[0]
            val second = indices[1]

            // In RTL, the first page in reading order sits on the right side.
            val leftIdx = if (direction == ReadingDirection.RTL) second else first
            val rightIdx = if (direction == ReadingDirection.RTL) first else second

            attachTapDetector(binding.ssivLeft, binding.root, onTap, consumes = false)
            attachTapDetector(binding.ssivRight, binding.root, onTap, consumes = false)
            attachTapDetector(binding.root, binding.root, onTap, consumes = true)

            val left = Slot(leftIdx, binding.ssivLeft, binding.fallbackLeft, binding.spinnerLeft, binding.pageErrorLeft)
            val right =
                Slot(rightIdx, binding.ssivRight, binding.fallbackRight, binding.spinnerRight, binding.pageErrorRight)
            slots = listOf(left, right)
            val margins = if (trim) {
                scope.async(start = CoroutineStart.LAZY) {
                    try {
                        pairMargins(source.marginsOf(leftIdx), source.marginsOf(rightIdx))
                    } catch (e: CancellationException) {
                        throw e
                    } catch (_: Exception) {
                        // A page that cannot be read leaves its partner whole too.
                        NO_TRIM to NO_TRIM
                    }
                }
            } else {
                null
            }
            pair = margins
            loadIntoSlot(left, source, scope, fit, margins?.let { { it.await().first } }, onSizeMeasured)
            loadIntoSlot(right, source, scope, fit, margins?.let { { it.await().second } }, onSizeMeasured)
        }

        fun recycle() {
            pair?.cancel()
            pair = null
            slots.forEach { it.release() }
            slots = emptyList()
        }
    }

    companion object {
        private const val ZOOM_DELAY_MS = 500L
        private const val ZOOM_IN_MS = 500L
        private const val PAN_MS = 300L

        /** The image view keeps its scale when the screen turns. */
        private fun refitOnResize(
            ssiv: SubsamplingScaleImageView,
            fit: () -> PageFit,
            onRefitToScreen: () -> Unit = {},
        ) {
            ssiv.addOnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
                val resized = right - left != oldRight - oldLeft || bottom - top != oldBottom - oldTop
                if (!resized || !ssiv.isReady) return@addOnLayoutChangeListener
                if (fit() == PageFit.FIT_SCREEN) {
                    ssiv.resetScaleAndCenter()
                    onRefitToScreen()
                } else {
                    applyFitScale(ssiv, fit())
                }
            }
        }

        private fun loadIntoSlot(
            slot: Slot,
            source: ReaderPageSource,
            scope: CoroutineScope,
            fit: PageFit,
            margins: (suspend () -> Insets)?,
            onSizeMeasured: () -> Unit,
            onImageReady: () -> Unit = {},
        ) {
            val index = slot.index
            val ssiv = slot.ssiv
            val fallback = slot.fallback
            val attempt = ++slot.attempt
            fun isCurrent() = slot.attempt == attempt

            fun fail() {
                slot.file = null
                slot.spinner.visibility = View.GONE
                ssiv.visibility = View.GONE
                fallback.visibility = View.GONE
                slot.error.pageErrorText.text = ssiv.context.getString(R.string.reader_page_error, index + 1)
                slot.error.btnPageRetry.setOnClickListener {
                    loadIntoSlot(slot, source, scope, fit, margins, onSizeMeasured, onImageReady)
                }
                slot.error.root.visibility = View.VISIBLE
            }

            ssiv.visibility = View.GONE
            fallback.visibility = View.GONE
            slot.error.root.visibility = View.GONE
            slot.spinner.visibility = View.VISIBLE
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

            slot.job = scope.launch {
                val file = try {
                    source.loadPage(index)
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    if (isCurrent()) fail()
                    return@launch
                }
                if (!isCurrent()) return@launch
                slot.file = file
                onSizeMeasured()
                // Known before the page is shown: it never changes size on screen.
                val insets = try {
                    margins?.invoke() ?: NO_TRIM
                } catch (e: CancellationException) {
                    // Also when the other page of the pair let go of it.
                    throw e
                } catch (_: Exception) {
                    NO_TRIM
                }
                if (!isCurrent()) return@launch
                slot.spinner.visibility = View.GONE
                ssiv.visibility = View.VISIBLE
                ssiv.setOnImageEventListener(object : SubsamplingScaleImageView.DefaultOnImageEventListener() {
                    override fun onReady() {
                        if (!isCurrent()) return
                        applyFitScale(ssiv, fit)
                        onImageReady()
                    }

                    override fun onImageLoadError(e: Exception?) {
                        if (!isCurrent()) return
                        ssiv.visibility = View.GONE
                        fallback.visibility = View.VISIBLE
                        fallback.load(file) {
                            listener(onError = { _, _ ->
                                if (isCurrent()) {
                                    source.forget(index)
                                    fail()
                                }
                            })
                        }
                    }
                })
                val image = ImageSource.uri(Uri.fromFile(file))
                val size = source.getCachedSize(index)
                slot.trim = WHOLE_PAGE
                slot.halved = false
                slot.heading = 0
                if (insets != NO_TRIM && size != null) {
                    val region = Rect(
                        (insets.left * size.width).roundToInt(),
                        (insets.top * size.height).roundToInt(),
                        size.width - (insets.right * size.width).roundToInt(),
                        size.height - (insets.bottom * size.height).roundToInt(),
                    )
                    image.region(region)
                    slot.trim = Area(
                        region.left.toFloat() / size.width,
                        region.top.toFloat() / size.height,
                        region.width().toFloat() / size.width,
                        region.height().toFloat() / size.height,
                    )
                }
                ssiv.setImage(image)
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
