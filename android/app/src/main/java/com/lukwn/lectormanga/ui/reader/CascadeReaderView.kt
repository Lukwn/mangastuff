package com.lukwn.lectormanga.ui.reader

import android.annotation.SuppressLint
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
import android.widget.TextView
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import coil.load
import com.davemorrissey.labs.subscaleview.ImageSource
import com.davemorrissey.labs.subscaleview.SubsamplingScaleImageView
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.prefs.TapZones
import com.lukwn.lectormanga.databinding.ItemReaderCascadePageBinding
import com.lukwn.lectormanga.databinding.ItemReaderEndPanelBinding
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

    var onPageChanged: ((Int) -> Unit)? = null
    var onToggleHud: (() -> Unit)? = null
    var onNextChapter: (() -> Unit)? = null
    var onBackToManga: (() -> Unit)? = null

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

    /**
     * Taps are read here because the page images ask their parents not to intercept their touches:
     * a listener in the list never got to see the finger being lifted.
     */
    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        tapDetector.onTouchEvent(ev)
        return super.dispatchTouchEvent(ev)
    }

    private fun View.hasButtonAt(rawX: Int, rawY: Int): Boolean {
        val location = IntArray(2)
        getLocationOnScreen(location)
        val inside = rawX in location[0] until location[0] + width && rawY in location[1] until location[1] + height
        if (visibility != View.VISIBLE || !inside) return false
        return hasOnClickListeners() || (this is ViewGroup && (0 until childCount).any { getChildAt(it).hasButtonAt(rawX, rawY) })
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
        hasNextChapter: Boolean,
        nextChapterName: String?,
    ) {
        this.pageSource = source
        this.scope = coroutineScope
        this.preloadAhead = preloadAhead
        this.tapZones = tapZones
        this.pageTransitions = pageTransitions
        this.gapPx = (cascadeGapDp * resources.displayMetrics.density).toInt().coerceAtLeast(0)
        setBackgroundColor(backgroundColor)
        this.currentReportedPage = -1

        val cascadeAdapter = CascadeAdapter(
            source = source,
            scope = coroutineScope,
            hasNextChapter = hasNextChapter,
            nextChapterName = nextChapterName,
            onNext = { onNextChapter?.invoke() },
            onBack = { onBackToManga?.invoke() },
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

    fun goToPage(pageIndex: Int) {
        val source = pageSource ?: return
        val target = pageIndex.coerceIn(0, (source.pageCount - 1).coerceAtLeast(0))
        layoutManager.scrollToPositionWithOffset(target, 0)
        currentReportedPage = target
        onPageChanged?.invoke(target)
        preloadAround(target)
    }

    fun step(direction: Int) {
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

        val lineY = (recycler.height * 0.45f).toInt()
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
                sc.launch { runCatching { source.loadPage(i) } }
            }
        }
    }

    private class CascadeAdapter(
        private val source: ReaderPageSource,
        private val scope: CoroutineScope,
        private val hasNextChapter: Boolean,
        private val nextChapterName: String?,
        private val onNext: () -> Unit,
        private val onBack: () -> Unit,
    ) : RecyclerView.Adapter<RecyclerView.ViewHolder>() {

        override fun getItemCount(): Int = source.pageCount + 1

        override fun getItemViewType(position: Int): Int =
            if (position < source.pageCount) TYPE_PAGE else TYPE_END

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
            val inflater = LayoutInflater.from(parent.context)
            return if (viewType == TYPE_PAGE) {
                PageVH(ItemReaderCascadePageBinding.inflate(inflater, parent, false))
            } else {
                EndVH(ItemReaderEndPanelBinding.inflate(inflater, parent, false))
            }
        }

        override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
            if (holder is PageVH) {
                holder.bind(position, source, scope)
            } else if (holder is EndVH) {
                holder.bind(hasNextChapter, nextChapterName, onNext, onBack)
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
    ) : RecyclerView.ViewHolder(binding.root) {
        private var loadJob: Job? = null
        private var boundIndex: Int = -1

        @SuppressLint("ClickableViewAccessibility")
        fun bind(index: Int, source: ReaderPageSource, scope: CoroutineScope) {
            recycle()
            boundIndex = index

            val rootWidth = itemView.resources.displayMetrics.widthPixels
            val knownSize = source.getCachedSize(index)
            applyAspectHeight(rootWidth, knownSize ?: PageSize(720, 1040))

            binding.ssiv.visibility = View.GONE
            binding.fallbackImage.visibility = View.GONE
            binding.errorText.visibility = View.GONE
            binding.spinner.visibility = View.VISIBLE

            val ssiv = binding.ssiv
            ssiv.isZoomEnabled = false
            ssiv.isPanEnabled = false
            ssiv.isQuickScaleEnabled = false
            ssiv.setMinimumScaleType(SubsamplingScaleImageView.SCALE_TYPE_CUSTOM)

            loadJob = scope.launch {
                val result = runCatching { source.loadPage(index) }
                if (boundIndex != index) return@launch
                result.onSuccess { file ->
                    val size = source.getCachedSize(index)
                    if (size != null) applyAspectHeight(rootWidth, size)
                    binding.spinner.visibility = View.GONE
                    ssiv.visibility = View.VISIBLE
                    ssiv.setOnImageEventListener(object : SubsamplingScaleImageView.DefaultOnImageEventListener() {
                        override fun onReady() {
                            if (boundIndex != index) return
                            val sWidth = ssiv.sWidth
                            val sHeight = ssiv.sHeight
                            if (sWidth > 0 && sHeight > 0) {
                                applyAspectHeight(rootWidth, PageSize(sWidth, sHeight))
                                val scale = rootWidth.toFloat() / sWidth.toFloat()
                                ssiv.minScale = scale
                                ssiv.maxScale = scale
                                ssiv.setScaleAndCenter(scale, PointF(sWidth / 2f, sHeight / 2f))
                            }
                        }

                        override fun onImageLoadError(e: Exception?) {
                            if (boundIndex != index) return
                            // Fallback for animated GIFs or unsupported formats.
                            ssiv.visibility = View.GONE
                            binding.fallbackImage.visibility = View.VISIBLE
                            binding.fallbackImage.load(file)
                        }
                    })
                    ssiv.setImage(ImageSource.uri(Uri.fromFile(file)))
                }.onFailure { err ->
                    binding.spinner.visibility = View.GONE
                    binding.errorText.visibility = View.VISIBLE
                    binding.errorText.text = err.message ?: "Error al cargar página ${index + 1}"
                    binding.errorText.setOnClickListener { bind(index, source, scope) }
                }
            }
        }

        private fun applyAspectHeight(widthPx: Int, size: PageSize) {
            val aspect = size.height.toFloat() / size.width.toFloat().coerceAtLeast(1f)
            val targetHeight = (widthPx * aspect).toInt().coerceAtLeast(200)
            val lp = binding.pageContainer.layoutParams
            if (lp.height != targetHeight) {
                lp.height = targetHeight
                binding.pageContainer.layoutParams = lp
            }
        }

        fun recycle() {
            loadJob?.cancel()
            loadJob = null
            boundIndex = -1
            binding.ssiv.recycle()
            binding.fallbackImage.setImageDrawable(null)
            binding.errorText.setOnClickListener(null)
        }
    }

    private class EndVH(
        private val binding: ItemReaderEndPanelBinding,
    ) : RecyclerView.ViewHolder(binding.root) {
        fun bind(hasNext: Boolean, nextName: String?, onNext: () -> Unit, onBack: () -> Unit) {
            binding.endSubtitle.text = if (hasNext && !nextName.isNullOrBlank()) {
                nextName
            } else {
                binding.root.context.getString(R.string.reader_no_more_chapters)
            }
            binding.btnNextChapter.visibility = if (hasNext) View.VISIBLE else View.GONE
            binding.btnNextChapter.setOnClickListener { onNext() }
            binding.btnBackToManga.setOnClickListener { onBack() }
        }
    }
}
