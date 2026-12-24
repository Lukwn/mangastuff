package com.lukwn.lectormanga.ui.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.drawable.Drawable
import android.util.AttributeSet
import android.util.LruCache
import android.view.View
import coil.imageLoader
import coil.request.ImageRequest
import coil.size.Precision
import coil.size.Scale
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.ui.common.INK_REFERENCE_WIDTH
import com.lukwn.lectormanga.ui.common.inkIn
import com.lukwn.lectormanga.ui.common.paperOf
import com.lukwn.lectormanga.ui.common.pickTone
import com.lukwn.lectormanga.ui.common.printExposure
import java.nio.ByteBuffer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * A cover printed in one ink over a flat colour, filling its box. Only the colour until the
 * drawing is made. The web does the same in `cover-print.ts`.
 */
class OneInkView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : View(context, attrs) {

    private class Print(val ink: Bitmap, val paper: Int)

    private val ratio = context.ratioOf(attrs)
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG).apply { color = context.getColor(R.color.bg_app) }
    private val matrix = Matrix()
    private var url: String? = null

    /** Null to take it from the cover itself. */
    private var paper: Int? = null
    private var print: Print? = null
    private var job: Job? = null

    /** Whether the drawing is made. */
    val isPrinted: Boolean get() = print != null

    fun show(url: String?, paper: Int? = null) {
        if (url == this.url && paper == this.paper) return
        job?.cancel()
        job = null
        this.url = url
        this.paper = paper
        print = url?.let(prints::get)
        invalidate()
        load()
    }

    private fun load() {
        val cover = url ?: return
        if (print != null || job?.isActive == true) return
        job = CoroutineScope(Dispatchers.Main.immediate).launch {
            val request = ImageRequest.Builder(context)
                .data(cover)
                .allowHardware(false)
                .size(WIDTH, MAX_HEIGHT)
                .scale(Scale.FIT)
                .precision(Precision.INEXACT)
                .build()
            val drawable = context.imageLoader.execute(request).drawable ?: return@launch
            val made = withContext(Dispatchers.Default) { runCatching { print(drawable) }.getOrNull() } ?: return@launch
            prints.put(cover, made)
            print = made
            invalidate()
        }
    }

    private fun print(cover: Drawable): Print {
        val height = (WIDTH * cover.intrinsicHeight / cover.intrinsicWidth.coerceAtLeast(1)).coerceIn(1, MAX_HEIGHT)
        val drawn = Bitmap.createBitmap(WIDTH, height, Bitmap.Config.ARGB_8888)
        // A copy: Coil may be showing the same drawable somewhere else.
        val copy = cover.constantState?.newDrawable()?.mutate() ?: cover
        copy.setBounds(0, 0, WIDTH, height)
        copy.draw(Canvas(drawn))
        val pixels = IntArray(WIDTH * height).also { drawn.getPixels(it, 0, WIDTH, 0, 0, WIDTH, height) }
        drawn.recycle()
        val ink = Bitmap.createBitmap(WIDTH, height, Bitmap.Config.ALPHA_8)
        ink.copyPixelsFromBuffer(ByteBuffer.wrap(inkIn(pixels, WIDTH, height, printExposure(pixels), WIDTH / INK_REFERENCE_WIDTH.toFloat())))
        return Print(ink, paperOf(pickTone(pixels)))
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        load()
    }

    override fun onDetachedFromWindow() {
        job?.cancel()
        job = null
        super.onDetachedFromWindow()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        setMeasuredDimension(width, heightFor(width, ratio, heightMeasureSpec))
    }

    override fun onDraw(canvas: Canvas) {
        canvas.drawColor(paper ?: print?.paper ?: context.getColor(R.color.bg_elevated))
        val ink = print?.ink ?: return
        val scale = maxOf(width / ink.width.toFloat(), height / ink.height.toFloat())
        matrix.setScale(scale, scale)
        matrix.postTranslate((width - ink.width * scale) / 2, (height - ink.height * scale) / 2)
        canvas.drawBitmap(ink, matrix, paint)
    }

    private companion object {
        /** A multiple of 4, so that the rows of an ALPHA_8 bitmap have no padding. */
        const val WIDTH = 500
        const val MAX_HEIGHT = 2 * WIDTH

        /** Each one takes under 1 MB. */
        val prints = LruCache<String, Print>(6)
    }
}
