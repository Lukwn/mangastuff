package com.lukwn.lectormanga.ui.widget

import android.annotation.SuppressLint
import android.content.Context
import android.util.AttributeSet
import android.view.View
import android.widget.ImageView
import com.lukwn.lectormanga.R

/** An image whose box has a shape of its own, unless it is told how tall to be. */
@SuppressLint("AppCompatCustomView")
class RatioImageView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : ImageView(context, attrs) {

    private val ratio = context.ratioOf(attrs)

    init {
        scaleType = ScaleType.CENTER_CROP
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = View.MeasureSpec.getSize(widthMeasureSpec)
        setMeasuredDimension(width, heightFor(width, ratio, heightMeasureSpec))
    }
}

/** `app:ratio`: height over width. */
internal fun Context.ratioOf(attrs: AttributeSet?): Float {
    val values = obtainStyledAttributes(attrs, R.styleable.Ratio)
    return values.getFloat(R.styleable.Ratio_ratio, 1.5f).also { values.recycle() }
}

internal fun heightFor(width: Int, ratio: Float, heightMeasureSpec: Int): Int =
    if (View.MeasureSpec.getMode(heightMeasureSpec) == View.MeasureSpec.EXACTLY) {
        View.MeasureSpec.getSize(heightMeasureSpec)
    } else {
        Math.round(width * ratio)
    }
