package com.lukwn.lectormanga.ui.widget

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.drawable.Drawable
import android.util.AttributeSet
import android.widget.ImageView
import coil.load
import coil.size.Scale
import com.lukwn.lectormanga.R

/** An illustration that fills its box. If it is taller, the upper part is kept: faces are there. */
@SuppressLint("AppCompatCustomView")
class ArtView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : ImageView(context, attrs) {

    /** How much of the height of the screen it may take. */
    var maxScreenShare = MAX_SCREEN_SHARE

    init {
        scaleType = ScaleType.MATRIX
        setBackgroundColor(context.getColor(R.color.bg_elevated))
    }

    fun show(image: Any?, onError: (() -> Unit)? = null) {
        // Coil cannot tell from the scale type that the box is filled.
        load(image) {
            scale(Scale.FILL)
            if (onError != null) listener(onError = { _, _ -> onError() })
        }
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        // On a phone on its side there has to be room for what goes below.
        val limit = (resources.displayMetrics.heightPixels * maxScreenShare).toInt()
        val height = minOf(MeasureSpec.getSize(heightMeasureSpec), limit)
        setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), height)
    }

    override fun setImageDrawable(drawable: Drawable?) {
        super.setImageDrawable(drawable)
        fill()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        fill()
    }

    private fun fill() {
        val image = drawable ?: return
        if (image.intrinsicWidth <= 0 || image.intrinsicHeight <= 0 || width == 0) return
        val scale = maxOf(width / image.intrinsicWidth.toFloat(), height / image.intrinsicHeight.toFloat())
        imageMatrix = imageMatrix.apply {
            setScale(scale, scale)
            postTranslate((width - image.intrinsicWidth * scale) / 2, (height - image.intrinsicHeight * scale) * TOP)
        }
    }

    private companion object {
        const val MAX_SCREEN_SHARE = 0.56f
        const val TOP = 0.22f
    }
}
