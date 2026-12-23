package com.lukwn.lectormanga.ui.reader.clipping

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.animation.DecelerateInterpolator
import com.lukwn.lectormanga.data.clips.Area

/** A copy of a page on the stage: [bitmap] is its [StageFrame.bounds] and [from] where the reader had it. */
class StagePicture(val frame: StageFrame, val from: ScreenRect, val bitmap: Bitmap)

private fun ScreenRect.towards(to: ScreenRect, t: Float) = ScreenRect(
    left + (to.left - left) * t,
    top + (to.top - top) * t,
    width + (to.width - width) * t,
    height + (to.height - height) * t,
)

private fun ScreenRect.rectF(inset: Float = 0f) = RectF(left + inset, top + inset, left + width - inset, top + height - inset)

/** Draws the pages on black, the panels that were found and the selection. */
@SuppressLint("ViewConstructor")
class ClipStageView(context: Context) : View(context) {

    private val density = resources.displayMetrics.density
    private val gestures = ClipGestures(
        slop = ViewConfiguration.get(context).scaledTouchSlop.toFloat(),
        handleReach = 20 * density,
        minSize = 24 * density,
    )
    private var pictures: List<StagePicture> = emptyList()
    private val bitmapPaint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val fill = Paint()
    private val line = Paint().apply {
        style = Paint.Style.STROKE
        color = Color.WHITE
    }

    private var entered = 0f
    private var panelsShown = 0f
    private var glide = 1f
    private var glideFrom: ScreenRect? = null
    private var pointer = MotionEvent.INVALID_POINTER_ID
    private val animators = ArrayList<ValueAnimator>()

    var onSelectionChanged: ((Selection) -> Unit)? = null

    val selection: Selection? get() = gestures.selection

    fun frame(page: Int): StageFrame = pictures[page].frame

    fun picture(page: Int): Bitmap = pictures[page].bitmap

    fun show(pictures: List<StagePicture>) {
        this.pictures = pictures
        gestures.frames = pictures.map { it.frame }
        animate(ENTER_MS) { entered = it }
    }

    fun showPanels(panels: Map<Int, List<Area>>) {
        gestures.panels = panels
        animate(PANELS_MS) { panelsShown = it }
    }

    fun select(selection: Selection) {
        val before = shownSelection()
        gestures.selection = selection
        selected(selection, before)
    }

    fun release() {
        animators.forEach { it.cancel() }
        animators.clear()
        pictures.forEach { it.bitmap.recycle() }
        pictures = emptyList()
        gestures.frames = emptyList()
        gestures.selection = null
    }

    private fun animate(duration: Long, update: (Float) -> Unit) {
        val animator = ValueAnimator.ofFloat(0f, 1f)
        animator.duration = duration
        animator.interpolator = DecelerateInterpolator()
        animator.addUpdateListener {
            update(it.animatedValue as Float)
            invalidate()
        }
        animators += animator
        animator.start()
    }

    /** The selection as it is on screen now, possibly half way there. */
    private fun shownSelection(): ScreenRect? {
        val selection = gestures.selection ?: return null
        val target = pictures[selection.page].frame.to.part(selection.area)
        return glideFrom?.towards(target, glide) ?: target
    }

    private fun selected(selection: Selection, before: ScreenRect?) {
        if (selection.snap && before != null) {
            glideFrom = before
            glide = 0f
            animate(GLIDE_MS) { glide = it }
        } else {
            glideFrom = null
        }
        invalidate()
        onSelectionChanged?.invoke(selection)
    }

    // Choosing by touch is all this view does; the buttons of the bar are the accessible way.
    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (pictures.isEmpty()) return true
        val before = shownSelection()
        val chosen = gestures.selection
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                pointer = event.getPointerId(0)
                gestures.down(event.x, event.y)
            }
            // Other fingers are ignored.
            MotionEvent.ACTION_MOVE -> {
                val i = event.findPointerIndex(pointer)
                if (i >= 0) gestures.move(event.getX(i), event.getY(i))
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP ->
                if (event.getPointerId(event.actionIndex) == pointer) {
                    pointer = MotionEvent.INVALID_POINTER_ID
                    gestures.up()
                }
            MotionEvent.ACTION_CANCEL -> gestures.cancel()
        }
        gestures.selection?.let { if (it != chosen) selected(it, before) }
        return true
    }

    override fun onDraw(canvas: Canvas) {
        canvas.drawColor(Color.BLACK)
        val selection = gestures.selection
        pictures.forEachIndexed { i, picture ->
            val page = picture.from.towards(picture.frame.to, entered)
            val shown = page.part(picture.frame.bounds).rectF()
            canvas.drawBitmap(picture.bitmap, null, shown, bitmapPaint)
            if (selection != null) return@forEachIndexed
            fill.color = Color.argb((VEIL_NONE * entered).toInt(), 0, 0, 0)
            canvas.drawRect(shown, fill)
            line.strokeWidth = 2 * density
            line.alpha = (255 * panelsShown).toInt()
            gestures.panels[i].orEmpty().forEach { canvas.drawRect(page.part(it).rectF(density), line) }
        }
        val chosen = shownSelection() ?: return
        val rect = chosen.rectF()
        fill.color = Color.argb(VEIL_SELECTED, 0, 0, 0)
        canvas.drawRect(0f, 0f, width.toFloat(), rect.top, fill)
        canvas.drawRect(0f, rect.bottom, width.toFloat(), height.toFloat(), fill)
        canvas.drawRect(0f, rect.top, rect.left, rect.bottom, fill)
        canvas.drawRect(rect.right, rect.top, width.toFloat(), rect.bottom, fill)
        line.alpha = 255
        line.strokeWidth = 3 * density
        canvas.drawRect(chosen.rectF(-1.5f * density), line)
        fill.color = Color.WHITE
        val half = 6 * density
        Handle.entries.forEach {
            val at = it.on(chosen)
            canvas.drawRect(at.x - half, at.y - half, at.x + half, at.y + half, fill)
        }
    }

    private companion object {
        const val ENTER_MS = 350L
        const val PANELS_MS = 300L
        const val GLIDE_MS = 200L
        /** 55 % and 74 % of black. */
        const val VEIL_NONE = 140
        const val VEIL_SELECTED = 189
    }
}
