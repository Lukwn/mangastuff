package com.lukwn.lectormanga.ui.reader.clipping

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.view.LayoutInflater
import android.view.View
import android.widget.FrameLayout
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.clips.Area
import com.lukwn.lectormanga.databinding.PartClipBarBinding
import com.lukwn.lectormanga.ui.reader.ReaderPageOnScreen
import kotlin.math.ceil
import kotlin.math.roundToInt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** What was chosen. Whoever receives it closes [region]. */
class Cut(
    /** 0-based. */
    val page: Int,
    val region: PageRegion,
    val area: Area,
    /** Where it is on screen, and how it looks there. */
    val rect: ScreenRect,
    val picture: Bitmap,
)

/**
 * Cutting: its own black screen with copies of the pages that were visible, stepped back to
 * leave room for the bar. The reading view underneath is not touched, and stays in sight until
 * the copies are ready.
 */
@SuppressLint("ViewConstructor")
class ClipOverlay(context: Context) : FrameLayout(context) {

    var onClose: (() -> Unit)? = null
    var onSave: ((Cut) -> Unit)? = null

    private val stage = ClipStageView(context)
    private val bar: PartClipBarBinding
    private var placements: List<Placement<ReaderPageOnScreen>> = emptyList()
    private val regions = ArrayList<PageRegion>()
    private var released = false
    private var job: Job? = null

    init {
        isClickable = true
        alpha = 0f
        contentDescription = context.getString(R.string.clip_action)
        addView(stage, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        bar = PartClipBarBinding.inflate(LayoutInflater.from(context), this, true)
        bar.btnClipCancel.setOnClickListener { onClose?.invoke() }
        bar.btnClipWhole.setOnClickListener { chooseWhole() }
        bar.btnClipSave.setOnClickListener { save() }
        stage.onSelectionChanged = ::describe
        describe(null)
    }

    /** [reader] fills the same space, and [press] is the point of it that was held, if any. */
    fun open(reader: View, pages: List<ReaderPageOnScreen>, press: Point?, scope: CoroutineScope) {
        val insets = ViewCompat.getRootWindowInsets(reader)
            ?.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        val left = insets?.left ?: 0
        val top = insets?.top ?: 0
        val right = insets?.right ?: 0
        bar.clipBar.updatePadding(left = left, right = right, bottom = insets?.bottom ?: 0)
        bar.clipBar.measure(
            MeasureSpec.makeMeasureSpec(reader.width, MeasureSpec.EXACTLY),
            MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED),
        )
        val density = resources.displayMetrics.density
        placements = placePages(
            pages = pages,
            stage = ScreenRect(
                left.toFloat(),
                top.toFloat(),
                (reader.width - left - right).toFloat(),
                (reader.height - top - bar.clipBar.measuredHeight).toFloat(),
            ),
            viewport = Size(reader.width.toFloat(), reader.height.toFloat()),
            padding = STAGE_PADDING_DP * density,
            sidePadding = STAGE_SIDE_PADDING_DP * density,
        )
        if (placements.isEmpty()) {
            post { onClose?.invoke() }
            return
        }
        if (placements.first().strip) bar.btnClipWhole.setText(R.string.clip_title_visible)

        job = scope.launch {
            try {
                val pictures = withContext(Dispatchers.IO) { placements.map(::copy) }
                stage.show(pictures)
                alpha = 1f
                analyse(press)
            } catch (ce: CancellationException) {
                throw ce
            } catch (_: Throwable) {
                // The page cannot be read, or there is no memory for it.
                onClose?.invoke()
            }
        }
    }

    private fun copy(placement: Placement<ReaderPageOnScreen>): StagePicture {
        val region = PageRegion.open(placement.page.file)
        adopt(region)
        val bounds = placement.bounds
        val bitmap = region.decode(
            bounds,
            ceil(placement.to.width * bounds.width).toInt(),
            ceil(placement.to.height * bounds.height).toInt(),
        )
        return StagePicture(StageFrame(placement.to, bounds), placement.page.rect, bitmap)
    }

    @Synchronized
    private fun adopt(region: PageRegion) {
        if (released) {
            region.close()
            throw CancellationException()
        }
        regions += region
    }

    /** After showing the pages: opening never waits for it, and without it one can still draw. */
    private suspend fun analyse(press: Point?) {
        val pages = synchronized(this) { regions.toList() }
        val found = withContext(Dispatchers.Default) {
            pages.indices.associateWith { i ->
                try {
                    analysePanels(pages[i], placements[i].bounds)
                } catch (ce: CancellationException) {
                    throw ce
                } catch (_: Throwable) {
                    emptyList()
                }
            }
        }
        stage.showPanels(found)
        if (press == null || stage.selection != null) return
        val i = placements.indexOfFirst {
            val at = it.page.rect.fraction(press.x, press.y)
            contains(it.page.trim, at)
        }
        if (i < 0) return
        val panel = panelAt(found[i].orEmpty(), placements[i].page.rect.fraction(press.x, press.y))
        stage.select(
            Selection(i, panel ?: placements[i].whole, if (panel != null) SelectionKind.PANEL else SelectionKind.WHOLE, snap = false),
        )
    }

    private fun chooseWhole() {
        if (alpha == 0f) return
        stage.select(Selection(0, placements[0].whole, SelectionKind.WHOLE, snap = true))
    }

    private fun describe(selection: Selection?) {
        val strip = placements.firstOrNull()?.strip == true
        bar.clipTitle.setText(
            when (selection?.kind) {
                null -> R.string.clip_title_none
                SelectionKind.PANEL -> R.string.clip_title_panel
                SelectionKind.OWN -> R.string.clip_title_own
                SelectionKind.WHOLE -> if (strip) R.string.clip_title_visible else R.string.clip_title_whole
            },
        )
        bar.clipDetail.setText(if (selection == null) R.string.clip_detail_none else R.string.clip_detail_selected)
        bar.btnClipWhole.setText(if (strip) R.string.clip_title_visible else R.string.clip_whole_page)
        bar.btnClipWhole.visibility = if (selection == null) View.VISIBLE else View.GONE
        bar.btnClipSave.visibility = if (selection == null) View.GONE else View.VISIBLE
    }

    private fun save() {
        val selection = stage.selection ?: return
        val frame = stage.frame(selection.page)
        val rect = frame.to.part(selection.area)
        val picture = screenCopy(stage.picture(selection.page), frame, rect)
        val region = synchronized(this) { regions.removeAt(selection.page) }
        onSave?.invoke(Cut(placements[selection.page].page.index, region, selection.area, rect, picture))
    }

    /** A bitmap of its own: the ones of the stage go away with it. */
    private fun screenCopy(source: Bitmap, frame: StageFrame, rect: ScreenRect): Bitmap {
        val shown = frame.to.part(frame.bounds)
        val scale = source.width / shown.width
        val from = Rect(
            ((rect.left - shown.left) * scale).roundToInt(),
            ((rect.top - shown.top) * scale).roundToInt(),
            ((rect.left + rect.width - shown.left) * scale).roundToInt(),
            ((rect.top + rect.height - shown.top) * scale).roundToInt(),
        )
        val copy = Bitmap.createBitmap(
            rect.width.roundToInt().coerceAtLeast(1),
            rect.height.roundToInt().coerceAtLeast(1),
            Bitmap.Config.ARGB_8888,
        )
        Canvas(copy).drawBitmap(source, from, Rect(0, 0, copy.width, copy.height), Paint(Paint.FILTER_BITMAP_FLAG))
        return copy
    }

    fun release() {
        job?.cancel()
        synchronized(this) {
            released = true
            regions.forEach { it.close() }
            regions.clear()
        }
        stage.release()
    }
}
