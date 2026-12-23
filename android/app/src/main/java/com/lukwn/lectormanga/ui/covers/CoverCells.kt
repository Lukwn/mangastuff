package com.lukwn.lectormanga.ui.covers

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.view.ViewGroup
import android.widget.ImageView
import androidx.core.content.res.ResourcesCompat
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import coil.load
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.clips.Clip
import com.lukwn.lectormanga.ui.clips.ClipRowView
import com.lukwn.lectormanga.ui.clips.WallRow
import com.lukwn.lectormanga.ui.clips.drawChosenMark

sealed interface CoverCell {
    data class Volume(val imageUrl: String, val number: String, val label: String, val chosen: Boolean) : CoverCell
    data class Wall(val row: WallRow<Clip>, val width: Int, val chosen: String?) : CoverCell
}

/** The cover of a volume, with its number painted on an ink label. */
@SuppressLint("AppCompatCustomView")
class VolumeTile(context: Context) : ImageView(context) {
    private val density = resources.displayMetrics.density
    private val label = Paint()
    private val frame = Paint()
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = ResourcesCompat.getFont(context, R.font.title)
        textSize = 22f * resources.displayMetrics.scaledDensity
        color = context.getColor(R.color.text_primary)
    }

    var number = ""
        set(value) {
            field = value
            invalidate()
        }

    init {
        scaleType = ScaleType.CENTER_CROP
        setBackgroundColor(context.getColor(R.color.bg_elevated))
        isFocusable = true
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        setMeasuredDimension(width, width * 3 / 2)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (isSelected) drawChosenMark(canvas, frame)
        // Inside the frame of the chosen one, which would cover the number.
        val edge = if (isSelected) 4f * density else 0f
        val bottom = height - edge
        label.color = context.getColor(R.color.bg_app)
        canvas.drawRect(
            edge,
            bottom - text.textSize - 4f * density,
            edge * 1.5f + text.measureText(number) + 8f * density,
            bottom,
            label,
        )
        canvas.drawText(number, edge * 1.5f, bottom - 3f * density, text)
    }
}

class CoverCellsAdapter(
    private val resolveUrl: (String?) -> String?,
    private val onVolume: (String) -> Unit,
    private val onClip: (Clip) -> Unit,
) : ListAdapter<CoverCell, RecyclerView.ViewHolder>(DIFF) {

    fun isVolume(position: Int): Boolean = getItem(position) is CoverCell.Volume

    override fun getItemViewType(position: Int): Int =
        if (getItem(position) is CoverCell.Volume) R.id.cover_volume_cell else R.id.cover_clip_row

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
        val view = if (viewType == R.id.cover_volume_cell) VolumeTile(parent.context) else ClipRowView(parent.context)
        view.layoutParams = RecyclerView.LayoutParams(
            RecyclerView.LayoutParams.MATCH_PARENT,
            RecyclerView.LayoutParams.WRAP_CONTENT,
        )
        return object : RecyclerView.ViewHolder(view) {}
    }

    override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
        when (val cell = getItem(position)) {
            is CoverCell.Volume -> (holder.itemView as VolumeTile).apply {
                number = cell.number
                isSelected = cell.chosen
                contentDescription = cell.label
                setOnClickListener { onVolume(cell.imageUrl) }
                load(resolveUrl("${cell.imageUrl}?size=256"))
            }
            is CoverCell.Wall -> (holder.itemView as ClipRowView).bind(cell.row, cell.width, resolveUrl, onClip, cell.chosen)
        }
    }

    private companion object {
        val DIFF = object : DiffUtil.ItemCallback<CoverCell>() {
            override fun areItemsTheSame(a: CoverCell, b: CoverCell): Boolean = when (a) {
                is CoverCell.Volume -> b is CoverCell.Volume && a.imageUrl == b.imageUrl
                is CoverCell.Wall -> b is CoverCell.Wall && a.row.boxes.first().item.id == b.row.boxes.first().item.id
            }

            override fun areContentsTheSame(a: CoverCell, b: CoverCell): Boolean = a == b
        }
    }
}
