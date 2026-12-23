package com.lukwn.lectormanga.ui.covers

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.Resources
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.util.AttributeSet
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import com.lukwn.lectormanga.R
import kotlin.math.min
import kotlin.math.roundToInt

/** The cover as it would look: 2:3, dragged, pinched or moved with the arrows. */
class CoverFrameView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : View(context, attrs) {

    private val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG)
    private val matrix = Matrix()

    var picture: Bitmap? = null
        set(value) {
            if (field === value) return
            field = value
            invalidate()
        }

    var framing: Framing = CENTRED
        set(value) {
            if (field == value) return
            field = value
            invalidate()
        }

    /** False while there is nothing to frame. */
    var movable = false
        set(value) {
            field = value
            isFocusable = value
        }

    /** Called for what the user moves or zooms here, not for [framing] set from outside. */
    var onFraming: ((Framing) -> Unit)? = null

    private var pointer = MotionEvent.INVALID_POINTER_ID
    private var lastX = 0f
    private var lastY = 0f

    private val pinch = ScaleGestureDetector(
        context,
        object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScale(detector: ScaleGestureDetector): Boolean {
                change(zoomTo(framing, framing.zoom * detector.scaleFactor))
                return true
            }
        },
    ).apply { isQuickScaleEnabled = false }

    init {
        setBackgroundColor(context.getColor(R.color.bg_elevated))
        contentDescription = context.getString(R.string.cover_frame)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        var height = preferredHeight(resources)
        var width = height * 2 / 3
        if (MeasureSpec.getMode(widthMeasureSpec) != MeasureSpec.UNSPECIFIED) {
            val room = MeasureSpec.getSize(widthMeasureSpec)
            if (width > room) {
                width = room
                height = room * 3 / 2
            }
        }
        setMeasuredDimension(width, height)
    }

    override fun onDraw(canvas: Canvas) {
        val bitmap = picture ?: return
        val rect = sourceRect(FrameSize(bitmap.width, bitmap.height), framing)
        val scale = (width / rect.width).toFloat()
        matrix.setTranslate(-rect.x.toFloat(), -rect.y.toFloat())
        matrix.postScale(scale, scale)
        canvas.save()
        canvas.clipRect(0, 0, width, height)
        canvas.drawBitmap(bitmap, matrix, paint)
        canvas.restore()
    }

    private fun move(dx: Float, dy: Float) {
        val bitmap = picture ?: return
        change(drag(framing, FrameSize(bitmap.width, bitmap.height), dx.toDouble(), dy.toDouble(), width.toDouble()))
    }

    private fun change(value: Framing) {
        if (value == framing) return
        framing = value
        onFraming?.invoke(value)
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (!movable) return false
        pinch.onTouchEvent(event)
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                parent?.requestDisallowInterceptTouchEvent(true)
                follow(event, 0)
            }
            MotionEvent.ACTION_MOVE -> {
                val index = event.findPointerIndex(pointer)
                if (index >= 0) {
                    if (!pinch.isInProgress) move(event.getX(index) - lastX, event.getY(index) - lastY)
                    lastX = event.getX(index)
                    lastY = event.getY(index)
                }
            }
            MotionEvent.ACTION_POINTER_UP -> if (event.getPointerId(event.actionIndex) == pointer) {
                follow(event, if (event.actionIndex == 0) 1 else 0)
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> pointer = MotionEvent.INVALID_POINTER_ID
        }
        return true
    }

    private fun follow(event: MotionEvent, index: Int) {
        pointer = event.getPointerId(index)
        lastX = event.getX(index)
        lastY = event.getY(index)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        val step = KEY_STEP_DP * resources.displayMetrics.density
        // The arrows move the frame over the picture, so the picture goes the other way.
        val (dx, dy) = when (keyCode) {
            KeyEvent.KEYCODE_DPAD_LEFT -> step to 0f
            KeyEvent.KEYCODE_DPAD_RIGHT -> -step to 0f
            KeyEvent.KEYCODE_DPAD_UP -> 0f to step
            KeyEvent.KEYCODE_DPAD_DOWN -> 0f to -step
            else -> return super.onKeyDown(keyCode, event)
        }
        if (!movable) return super.onKeyDown(keyCode, event)
        move(dx, dy)
        return true
    }

    companion object {
        private const val KEY_STEP_DP = 12
        private const val HEIGHT_DP = 330
        /** Of the screen, on a short one. */
        private const val SCREEN_SHARE = 0.55f

        /** In pixels; known before being laid out, to decode the picture at its size. */
        fun preferredHeight(resources: Resources): Int {
            val dp = min(HEIGHT_DP.toFloat(), resources.configuration.screenHeightDp * SCREEN_SHARE)
            return (dp * resources.displayMetrics.density).roundToInt()
        }
    }
}
