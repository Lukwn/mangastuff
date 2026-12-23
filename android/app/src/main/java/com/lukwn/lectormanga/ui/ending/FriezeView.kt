package com.lukwn.lectormanga.ui.ending

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.drawable.Drawable
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.widget.HorizontalScrollView
import android.widget.ImageView
import coil.dispose
import coil.load
import coil.size.Scale
import com.lukwn.lectormanga.R
import kotlin.math.abs
import kotlin.math.roundToInt

/** With more volumes than this the strips would be too thin: the frieze scrolls instead. */
private const val MAX_FITTING = 24
/** Width of the open one over the height of the frieze. */
private const val OPEN_RATIO = 0.7f
/** How much a closed strip enlarges its picture, from the top. */
private const val CLOSED_SCALE = 1.55f

/**
 * One volume of the frieze: its picture is drawn for the open width and centred in whatever the
 * strip is, enlarged when closed.
 */
@SuppressLint("AppCompatCustomView")
class FriezeStrip(context: Context) : ImageView(context) {
    var openWidth = 0
    var openness = 0f
    /** The url it holds or is loading. */
    var key: String? = null

    init {
        scaleType = ScaleType.MATRIX
        setBackgroundColor(context.getColor(R.color.bg_elevated))
        isFocusable = true
    }

    override fun setImageDrawable(drawable: Drawable?) {
        super.setImageDrawable(drawable)
        place()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        place()
    }

    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        super.onLayout(changed, left, top, right, bottom)
        place()
    }

    fun place() {
        val image = drawable ?: return
        if (image.intrinsicWidth <= 0 || image.intrinsicHeight <= 0 || openWidth <= 0 || height == 0) return
        val cover = maxOf(openWidth / image.intrinsicWidth.toFloat(), height / image.intrinsicHeight.toFloat())
        val x = (width - openWidth) / 2f + (openWidth - image.intrinsicWidth * cover) / 2
        val y = (height - image.intrinsicHeight * cover) * 0.1f
        val zoom = CLOSED_SCALE - (CLOSED_SCALE - 1) * openness
        imageMatrix = imageMatrix.apply {
            setScale(cover, cover)
            postTranslate(x, y)
            postScale(zoom, zoom, width / 2f, 0f)
        }
        invalidate()
    }
}

/**
 * The volumes side by side as strips, with one open. Up to [MAX_FITTING] they fill the width and
 * a finger sliding sideways opens the one under it; with more, it goes inside a horizontal scroll.
 */
class FriezeView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : ViewGroup(context, attrs) {

    private val density = resources.displayMetrics.density
    private val gap = (3 * density).roundToInt()
    private val strip = ((if (resources.configuration.screenWidthDp >= 600) 36 else 28) * density).roundToInt()
    private val slop = ViewConfiguration.get(context).scaledTouchSlop

    /** The address of the picture of a volume, at the given size. */
    private var url: (Int, Int) -> String? = { _, _ -> null }
    private var shares = FloatArray(0)
    private var closedWidth = 0f
    private var openWidth = 0
    private var animator: ValueAnimator? = null
    private var centrePending = false
    private var downX = 0f
    private var downY = 0f
    private var sliding = false

    var open = 0
        private set
    var onOpen: (Int) -> Unit = {}

    private val scrolls: Boolean get() = childCount > MAX_FITTING
    private val scroller: HorizontalScrollView? get() = parent as? HorizontalScrollView

    fun bind(descriptions: List<String>, initial: Int, url: (index: Int, size: Int) -> String?) {
        this.url = url
        animator?.cancel()
        removeAllViews()
        open = initial.coerceIn(0, (descriptions.size - 1).coerceAtLeast(0))
        shares = FloatArray(descriptions.size) { if (it == open) 1f else 0f }
        descriptions.forEachIndexed { index, description ->
            val view = FriezeStrip(context)
            view.contentDescription = description
            view.isSelected = index == open
            view.setOnClickListener { open(index) }
            addView(view)
        }
        centrePending = true
        requestLayout()
    }

    fun open(index: Int) {
        if (index == open || index !in 0 until childCount) return
        getChildAt(open).isSelected = false
        open = index
        getChildAt(open).isSelected = true
        onOpen(index)

        val from = shares.copyOf()
        animator?.cancel()
        fun move(t: Float) {
            for (i in shares.indices) shares[i] = from[i] + ((if (i == open) 1f else 0f) - from[i]) * t
            place()
        }
        if (ValueAnimator.areAnimatorsEnabled()) {
            animator = ValueAnimator.ofFloat(0f, 1f).apply {
                duration = 350
                addUpdateListener { move(it.animatedValue as Float) }
                start()
            }
        } else {
            move(1f)
        }
        loadVisible()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val height = MeasureSpec.getSize(heightMeasureSpec)
        val count = childCount
        val ideal = (height * OPEN_RATIO).roundToInt()
        val width = when {
            // Wider than the viewport: as wide as its strips.
            scrolls -> ideal + (count - 1) * (strip + gap)
            // The scroll view asks again with its own width.
            MeasureSpec.getMode(widthMeasureSpec) == MeasureSpec.UNSPECIFIED -> 0
            else -> MeasureSpec.getSize(widthMeasureSpec)
        }
        openWidth = minOf(ideal, width)
        closedWidth = when {
            scrolls -> strip.toFloat()
            count > 1 -> ((width - openWidth - gap * (count - 1)) / (count - 1f)).coerceAtLeast(0f)
            else -> 0f
        }
        setMeasuredDimension(width, height)
        measureStrips(height)
    }

    private fun stripWidth(index: Int, share: Float = shares[index]) = closedWidth + (openWidth - closedWidth) * share

    private fun measureStrips(height: Int) {
        var x = 0f
        for (i in 0 until childCount) {
            val view = getChildAt(i) as FriezeStrip
            val end = x + stripWidth(i)
            view.openWidth = openWidth
            view.openness = shares[i]
            view.measure(
                MeasureSpec.makeMeasureSpec((end.roundToInt() - x.roundToInt()).coerceAtLeast(0), MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
            )
            x = end + gap
        }
    }

    /** The whole is as wide during the animation as before it: the parents need not measure again. */
    private fun place() {
        measureStrips(height)
        var x = 0f
        for (i in 0 until childCount) {
            val view = getChildAt(i) as FriezeStrip
            val left = x.roundToInt()
            view.layout(left, 0, left + view.measuredWidth, height)
            view.place()
            x += stripWidth(i) + gap
        }
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        place()
        // Once the scroll view knows its own size.
        post {
            val viewport = scroller?.width ?: 0
            if (centrePending && viewport > 0) {
                centrePending = false
                if (scrolls) scroller?.scrollTo((open * (strip + gap) - (viewport - openWidth) / 2).coerceAtLeast(0), 0)
            }
            loadVisible()
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        scroller?.setOnScrollChangeListener { _, _, _, _, _ -> loadVisible() }
        post { loadVisible() }
    }

    override fun onDetachedFromWindow() {
        animator?.end()
        for (i in 0 until childCount) release(getChildAt(i) as FriezeStrip)
        super.onDetachedFromWindow()
    }

    /** Only what is on screen, and a little more, holds a bitmap: there may be a hundred volumes. */
    private fun loadVisible() {
        val viewport = scroller?.width ?: width
        if (viewport <= 0 || !isAttachedToWindow) return
        val from = (scroller?.scrollX ?: 0) - viewport / 4
        val to = (scroller?.scrollX ?: 0) + viewport + viewport / 4
        var x = 0f
        for (i in 0 until childCount) {
            val view = getChildAt(i) as FriezeStrip
            // Where it will be once the animation ends.
            val end = x + stripWidth(i, if (i == open) 1f else 0f)
            if (end >= from && x <= to) {
                val address = url(i, if (i == open) 512 else 256)
                if (address != view.key) {
                    view.key = address
                    view.load(address) {
                        scale(Scale.FILL)
                        size(openWidth.coerceAtLeast(1), height.coerceAtLeast(1))
                        crossfade(false)
                        // The smaller one stays while the larger one arrives.
                        placeholder(view.drawable)
                    }
                }
            } else {
                release(view)
            }
            x = end + gap
        }
    }

    private fun release(view: FriezeStrip) {
        if (view.key == null) return
        view.key = null
        view.dispose()
        view.setImageDrawable(null)
    }

    private fun stripAt(x: Float): Int {
        var end = 0f
        for (i in 0 until childCount) {
            end += stripWidth(i, if (i == open) 1f else 0f) + gap
            if (x < end) return i
        }
        return childCount - 1
    }

    override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
        when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downX = ev.x
                downY = ev.y
                sliding = false
            }
            MotionEvent.ACTION_MOVE -> {
                val dx = abs(ev.x - downX)
                // A vertical gesture is left to the page.
                if (!scrolls && dx > slop && dx > abs(ev.y - downY)) {
                    sliding = true
                    parent.requestDisallowInterceptTouchEvent(true)
                }
            }
        }
        return sliding
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (!sliding) return false
        if (event.actionMasked == MotionEvent.ACTION_MOVE) open(stripAt(event.x))
        return true
    }
}
