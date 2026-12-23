package com.lukwn.lectormanga.ui.clips

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.util.AttributeSet
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import coil.dispose
import coil.load
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.clips.Clip
import kotlin.math.roundToInt

/** One clipping on the wall; its label is painted, like those of the covers. */
@SuppressLint("AppCompatCustomView")
class ClipTile(context: Context) : ImageView(context) {
    private val density = resources.displayMetrics.density
    private val label = Paint()
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = Typeface.create("sans-serif", Typeface.BOLD)
        textSize = 12f * resources.displayMetrics.scaledDensity
    }

    /** It is only on this device. */
    var pending = false
        set(value) {
            if (field == value) return
            field = value
            invalidate()
        }

    /** What else to say on it; that it is pending goes first. */
    var note: String? = null
        set(value) {
            if (field == value) return
            field = value
            invalidate()
        }

    init {
        scaleType = ScaleType.CENTER_CROP
        setBackgroundColor(context.getColor(R.color.bg_elevated))
        isFocusable = true
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (isSelected) drawChosenMark(canvas, label)
        val note = (if (pending) context.getString(R.string.clips_pending) else note) ?: return
        val pad = 6f * density
        val top = height - (text.textSize + 10f * density)
        label.color = context.getColor(R.color.bg_app)
        canvas.drawRect(0f, top, text.measureText(note) + pad * 2, height.toFloat(), label)
        text.color = context.getColor(R.color.text_primary)
        canvas.drawText(note, pad, height - 7f * density, text)
    }
}

/** What is chosen: a white frame with a thin ink one inside. */
fun View.drawChosenMark(canvas: Canvas, paint: Paint) {
    val density = resources.displayMetrics.density
    fun ring(inset: Float, thickness: Float, color: Int) {
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = thickness
        paint.color = color
        val middle = inset + thickness / 2
        canvas.drawRect(middle, middle, width - middle, height - middle, paint)
        paint.style = Paint.Style.FILL
    }
    ring(0f, 4f * density, context.getColor(R.color.text_primary))
    ring(4f * density, 2f * density, context.getColor(R.color.bg_app))
}

/** A row of the wall. Its tiles are reused, and placed to the pixel so that no seams show. */
class ClipRowView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : ViewGroup(context, attrs) {

    private var edges = IntArray(0)
    private var shown = 0
    private var rowHeight = 0
    private var gap = 0

    /** [width] is that of the wall in pixels; the row comes in dp. */
    fun bind(
        row: WallRow<Clip>,
        width: Int,
        resolveUrl: (String?) -> String?,
        onOpen: (Clip) -> Unit,
        /** Id of the one to mark as chosen. */
        chosen: String? = null,
        /** Painted on every tile. */
        note: String? = null,
    ) {
        val density = resources.displayMetrics.density
        val widthDp = width / density
        gap = (wallGap(widthDp) * density).roundToInt()
        rowHeight = (row.height * density).roundToInt()
        shown = row.boxes.size
        edges = IntArray(shown * 2)
        while (childCount < shown) addView(ClipTile(context))

        var x = 0f
        var left = 0
        row.boxes.forEachIndexed { index, box ->
            val end = x + box.width
            val full = index == shown - 1 && end >= widthDp - 0.5f
            val right = if (full) width else (end * density).roundToInt()
            edges[index * 2] = left
            edges[index * 2 + 1] = right
            x = end + wallGap(widthDp)
            left = right + gap

            val clip = box.item
            val tile = getChildAt(index) as ClipTile
            tile.visibility = VISIBLE
            tile.pending = clip.pendingFile != null
            tile.note = note
            tile.isSelected = clip.id == chosen
            tile.contentDescription =
                context.getString(R.string.clips_description, clip.mangaTitle, clip.chapterName, clip.page + 1)
            tile.setOnClickListener { onOpen(clip) }
            val size = right - edges[index * 2]
            tile.load(clip.pendingFile ?: resolveUrl(clip.imageUrl)) {
                size(size.coerceAtLeast(1), rowHeight.coerceAtLeast(1))
            }
        }
        for (index in shown until childCount) {
            val spare = getChildAt(index) as ClipTile
            spare.visibility = GONE
            spare.dispose()
        }
        requestLayout()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        for (index in 0 until shown) {
            getChildAt(index).measure(
                MeasureSpec.makeMeasureSpec(edges[index * 2 + 1] - edges[index * 2], MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(rowHeight, MeasureSpec.EXACTLY),
            )
        }
        setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), rowHeight + gap)
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        for (index in 0 until shown) {
            getChildAt(index).layout(edges[index * 2], 0, edges[index * 2 + 1], rowHeight)
        }
    }
}
