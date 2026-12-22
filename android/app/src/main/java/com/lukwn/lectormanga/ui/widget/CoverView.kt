package com.lukwn.lectormanga.ui.widget

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Shader
import android.graphics.Typeface
import android.util.AttributeSet
import android.view.View
import android.view.ViewOutlineProvider
import android.widget.ImageView
import com.lukwn.lectormanga.R

/**
 * A cover drawn as a printed volume: 2:3, rounded corners and the fold of the spine. Its two
 * labels are painted here instead of being views, because there are dozens of covers on
 * screen and this is what a slow tablet measures and draws the most.
 */
@SuppressLint("AppCompatCustomView")
class CoverView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : ImageView(context, attrs) {

    private val density = resources.displayMetrics.density
    private val spine = Paint()
    private val label = Paint(Paint.ANTI_ALIAS_FLAG)
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        textSize = 11f * resources.displayMetrics.scaledDensity
    }

    /** Chapters left to read, on the yellow tab of the top corner. */
    var tab: String? = null
        set(value) {
            if (field == value) return
            field = value
            invalidate()
        }

    /** Any other short fact, on a dark label at the bottom. */
    var note: String? = null
        set(value) {
            if (field == value) return
            field = value
            invalidate()
        }

    init {
        val values = context.obtainStyledAttributes(attrs, R.styleable.CoverView)
        val radius = values.getDimension(R.styleable.CoverView_coverRadius, 5f * density)
        values.recycle()
        scaleType = ScaleType.CENTER_CROP
        setBackgroundColor(context.getColor(R.color.bg_elevated))
        outlineProvider = object : ViewOutlineProvider() {
            override fun getOutline(view: View, outline: Outline) {
                outline.setRoundRect(0, 0, view.width, view.height, radius)
            }
        }
        clipToOutline = true
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        setMeasuredDimension(width, width * 3 / 2)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        spine.shader = LinearGradient(0f, 0f, w * SPINE, 0f, SPINE_COLORS, SPINE_STOPS, Shader.TileMode.CLAMP)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (drawable != null) canvas.drawRect(0f, 0f, width * SPINE, height.toFloat(), spine)
        val pad = 6f * density
        val radius = 4f * density
        val height = text.textSize + 7f * density
        tab?.let {
            val right = pad + text.measureText(it) + pad * 2
            label.color = context.getColor(R.color.obi)
            // Its top corners are above the cover: it hangs from the edge.
            canvas.drawRoundRect(pad, -radius, right, height, radius, radius, label)
            text.color = context.getColor(R.color.bg_app)
            canvas.drawText(it, pad * 2, height - 5.5f * density, text)
        }
        note?.let {
            val bottom = this.height - pad
            label.color = NOTE_COLOR
            canvas.drawRoundRect(pad, bottom - height, pad + text.measureText(it) + pad * 2, bottom, radius, radius, label)
            text.color = context.getColor(R.color.text_primary)
            canvas.drawText(it, pad * 2, bottom - 5.5f * density, text)
        }
    }

    private companion object {
        const val SPINE = 0.075f
        const val NOTE_COLOR = 0xD90D0D14.toInt()
        val SPINE_COLORS = intArrayOf(0x59000000, 0x33FFFFFF, 0x4D000000, 0x00000000)
        val SPINE_STOPS = floatArrayOf(0f, 0.3f, 0.55f, 1f)
    }
}
