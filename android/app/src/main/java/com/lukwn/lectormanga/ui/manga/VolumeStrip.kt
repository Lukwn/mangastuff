package com.lukwn.lectormanga.ui.manga

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.os.Bundle
import android.os.Parcelable
import android.os.SystemClock
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import coil.dispose
import coil.load
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.covers.Volume
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.databinding.ItemVolumeStripBinding
import com.lukwn.lectormanga.ui.common.ChapterLabel
import com.lukwn.lectormanga.ui.common.obi
import com.lukwn.lectormanga.ui.covers.localesOf

// The «Tomos» view of the manga page: the strip of volumes and the panel of the open one.
// Same texts as volume-shelf.tsx and volume-panel.tsx in the web.

private val VERTICAL_GENRE = Regex("webtoon|manhwa|manhua|long ?strip|web comic|tira vertical", RegexOption.IGNORE_CASE)

/** Read by scrolling down, going by what its source says (mirror of `isVertical` in tome-utils.ts). */
fun isVertical(genres: List<String>): Boolean = genres.any { VERTICAL_GENRE.containsMatchIn(it) }

/** What the page remembers about its view by volumes. */
class VolumeViewState {
    var volumes: List<Volume> = emptyList()
    /** The service has been asked, which is done once per screen. */
    var requested = false
    /** No more volumes are coming. */
    var settled = false
    /** Whether volumes are the view here; null until there is something to decide about. */
    var choice: Boolean? = null
    /** The key of the open group. */
    var openKey: String? = null
    private var firstShownAt = 0L

    /**
     * Volumes that arrive late, or with the list scrolled, only add their tab: the page must not
     * jump under the reader.
     */
    fun showsVolumes(preferred: Boolean, available: Boolean, scrolled: Boolean): Boolean {
        val now = SystemClock.elapsedRealtime()
        if (firstShownAt == 0L) firstShownAt = now
        if (available && choice == null) choice = preferred && now - firstShownAt < SWITCH_WITHIN_MS && !scrolled
        return available && choice == true
    }

    /** The picked one; if it is not there, the one with the next chapter, or else the first. */
    fun openGroup(groups: List<VolumeGroup>, nextId: Int?, final: Boolean): VolumeGroup {
        groups.find { it.key == openKey }?.let { return it }
        val fallback = groups.find { group -> group.chapters.any { it.id == nextId } } ?: groups.first()
        // With volumes still to come, the key that was saved may show up with them.
        if (final) openKey = fallback.key
        return fallback
    }

    fun save(state: Bundle) {
        openKey?.let { state.putString(STATE_OPEN, it) }
        choice?.let { state.putBoolean(STATE_CHOICE, it) }
    }

    fun restore(state: Bundle) {
        openKey = state.getString(STATE_OPEN)
        if (state.containsKey(STATE_CHOICE)) choice = state.getBoolean(STATE_CHOICE)
    }

    private companion object {
        const val SWITCH_WITHIN_MS = 2_500L
        const val STATE_OPEN = "volume_open"
        const val STATE_CHOICE = "volume_view"
    }
}

data class VolumeCard(
    val key: String,
    val label: String,
    val loose: Boolean,
    /** Shown where there is no cover. */
    val placeholder: String,
    val imageUrl: String?,
    val done: Boolean,
    /** Read share of a partly read one, else 0. */
    val share: Float,
    val open: Boolean,
    val description: String,
)

data class VolumePanel(
    val cards: List<VolumeCard>,
    val title: String,
    val loose: Boolean,
    val caption: String,
    val target: ReadTarget,
    /** What «Marcar como leído» and «Descargar» act on; hidden when empty. */
    val unread: List<Chapter>,
    val missing: List<Chapter>,
)

private fun readState(group: VolumeGroup): String = when (group.read) {
    0 -> "sin leer"
    group.total -> "leído"
    else -> "${group.read} de ${group.total} leídos"
}

fun volumePanel(
    groups: List<VolumeGroup>,
    open: VolumeGroup,
    volumes: List<Volume>,
    isRead: (Chapter) -> Boolean,
    lastPageRead: (Chapter) -> Int,
    isMissing: (Chapter) -> Boolean,
): VolumePanel {
    val locale = localesOf(volumes).firstOrNull()
    val cards = groups.map { group ->
        val covers = group.volume?.toDouble()?.let { number ->
            volumes.find { it.volume.toDoubleOrNull() == number }?.covers
        }
        VolumeCard(
            key = group.key,
            label = groupShortTitle(group),
            loose = group.volume == null,
            placeholder = group.volume ?: "···",
            imageUrl = (covers?.find { it.locale == locale } ?: covers?.firstOrNull())?.imageUrl,
            done = group.read == group.total,
            share = if (group.read < group.total) group.read.toFloat() / group.total else 0f,
            open = group.key == open.key,
            description = "${groupTitle(group)}, ${readState(group)}",
        )
    }
    return VolumePanel(
        cards = cards,
        title = groupTitle(open),
        loose = open.volume == null,
        caption = groupCaption(open),
        target = readTarget(open, isRead, lastPageRead),
        unread = open.chapters.filterNot(isRead),
        missing = open.chapters.filter(isMissing),
    )
}

private fun Context.dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

/** A 2:3 cover, or a flat tile with its number, with the read share and the frame of the open one. */
@SuppressLint("AppCompatCustomView")
private class VolumeCoverView(context: Context) : ImageView(context) {
    private val density = resources.displayMetrics.density
    private val accent = context.obi()
    private val paint = Paint()
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = ResourcesCompat.getFont(context, R.font.title)
        textSize = 44f * resources.displayMetrics.scaledDensity
        textAlign = Paint.Align.CENTER
        color = context.getColor(R.color.text_primary)
    }
    var card: VolumeCard? = null
        set(value) {
            field = value
            invalidate()
        }

    init {
        scaleType = ScaleType.CENTER_CROP
        setBackgroundColor(context.getColor(R.color.bg_elevated))
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        setMeasuredDimension(width, width * 3 / 2)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val card = card ?: return
        if (drawable == null) {
            canvas.drawText(card.placeholder, width / 2f, (height - text.ascent() - text.descent()) / 2f, text)
        }
        if (card.share > 0f) {
            paint.style = Paint.Style.FILL
            paint.color = accent
            canvas.drawRect(0f, height - 6f * density, width * card.share, height.toFloat(), paint)
        }
        if (card.open) {
            frame(canvas, 0f, 4f * density, R.color.text_primary)
            frame(canvas, 4f * density, 3f * density, R.color.bg_app)
        }
    }

    private fun frame(canvas: Canvas, inset: Float, thickness: Float, colour: Int) {
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = thickness
        paint.color = context.getColor(colour)
        val edge = inset + thickness / 2
        canvas.drawRect(edge, edge, width - edge, height - edge, paint)
    }
}

private class VolumeCardsAdapter(
    private val resolveUrl: (String?) -> String?,
    private val onPick: (String) -> Unit,
) : ListAdapter<VolumeCard, VolumeCardsAdapter.VH>(DIFF) {

    class VH(val root: LinearLayout, val cover: VolumeCoverView, val label: TextView) : RecyclerView.ViewHolder(root) {
        var shownUrl: String? = null
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
        val context = parent.context
        val root = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = RecyclerView.LayoutParams(context.dp(CARD_DP), RecyclerView.LayoutParams.WRAP_CONTENT)
                .apply { marginEnd = context.dp(GAP_DP) }
            isFocusable = true
        }
        val cover = VolumeCoverView(context)
        val label = TextView(context).apply {
            typeface = ResourcesCompat.getFont(context, R.font.title)
            includeFontPadding = false
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            gravity = Gravity.CENTER_VERTICAL
        }
        root.addView(cover, LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
        // One height for both sizes of text, so that the strip does not change its own.
        val line = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 34f, context.resources.displayMetrics)
        root.addView(label, LinearLayout.LayoutParams.MATCH_PARENT, line.toInt())
        return VH(root, cover, label)
    }

    override fun onBindViewHolder(holder: VH, position: Int) {
        val card = getItem(position)
        val context = holder.root.context
        holder.label.text = card.label
        holder.label.textSize = if (card.loose) 20f else 28f
        holder.label.setTextColor(context.getColor(if (card.open) R.color.text_primary else R.color.text_muted))
        holder.cover.card = card
        holder.cover.alpha = if (card.done && !card.open) READ_ALPHA else 1f
        if (card.imageUrl == null) {
            holder.cover.dispose()
            holder.cover.setImageDrawable(null)
            holder.shownUrl = null
        } else if (card.imageUrl != holder.shownUrl) {
            holder.shownUrl = card.imageUrl
            holder.cover.load(resolveUrl("${card.imageUrl}?size=256"))
        }
        holder.root.isSelected = card.open
        holder.root.contentDescription = card.description
        holder.root.setOnClickListener { onPick(card.key) }
    }

    companion object {
        const val CARD_DP = 88
        private const val GAP_DP = 8
        private const val READ_ALPHA = 0.45f

        private val DIFF = object : DiffUtil.ItemCallback<VolumeCard>() {
            override fun areItemsTheSame(a: VolumeCard, b: VolumeCard) = a.key == b.key
            override fun areContentsTheSame(a: VolumeCard, b: VolumeCard) = a == b
        }
    }
}

/** A single row between the header and the chapters; none out of the view by volumes. */
class VolumeStripAdapter(
    private val resolveUrl: (String?) -> String?,
    private val onPick: (String) -> Unit,
    private val onRead: (Chapter) -> Unit,
    private val onMarkRead: (List<Chapter>) -> Unit,
    private val onDownload: (List<Chapter>) -> Unit,
) : RecyclerView.Adapter<VolumeStripAdapter.VH>() {

    private var panel: VolumePanel? = null
    private var bound: VH? = null
    /** Where the strip was when its row left the screen. */
    private var savedScroll: Parcelable? = null

    fun submit(next: VolumePanel?) {
        val previous = panel
        if (next == previous) return
        panel = next
        when {
            next == null -> {
                savedScroll = null
                notifyItemRemoved(0)
            }
            previous == null -> notifyItemInserted(0)
            else -> bound?.bind(next)
        }
    }

    override fun getItemCount(): Int = if (panel == null) 0 else 1

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH =
        VH(ItemVolumeStripBinding.inflate(LayoutInflater.from(parent.context), parent, false))

    override fun onBindViewHolder(holder: VH, position: Int) {
        bound = holder
        panel?.let(holder::bind)
    }

    override fun onViewRecycled(holder: VH) {
        if (panel != null) savedScroll = holder.b.rvVolumes.layoutManager?.onSaveInstanceState()
        holder.placed = false
        if (bound === holder) bound = null
    }

    inner class VH(val b: ItemVolumeStripBinding) : RecyclerView.ViewHolder(b.root) {
        private val cards = VolumeCardsAdapter(resolveUrl, onPick)
        /** The open one is centred only when the row is first shown. */
        var placed = false

        init {
            b.rvVolumes.layoutManager = LinearLayoutManager(b.root.context, LinearLayoutManager.HORIZONTAL, false)
            b.rvVolumes.itemAnimator = null
            b.rvVolumes.adapter = cards
            b.btnVolumeRead.setOnClickListener { panel?.let { onRead(it.target.chapter) } }
            b.btnVolumeMarkRead.setOnClickListener { panel?.let { onMarkRead(it.unread) } }
            b.btnVolumeDownload.setOnClickListener { panel?.let { onDownload(it.missing) } }
        }

        fun bind(panel: VolumePanel) {
            val context = b.root.context
            cards.submitList(panel.cards) { place(panel) }
            b.volumeTitle.text = panel.title
            b.volumeTitle.textSize = if (panel.loose) 40f else 56f
            b.volumeCaption.text = panel.caption
            val chapter = panel.target.chapter
            b.btnVolumeRead.text = when (panel.target.kind) {
                ReadKind.START ->
                    context.getString(if (panel.loose) R.string.manga_start_reading else R.string.volume_start)
                ReadKind.CONTINUE -> context.getString(
                    R.string.manga_continue_reading,
                    ChapterLabel.reference(chapter.name, chapter.chapterNumber),
                )
                ReadKind.REREAD ->
                    context.getString(if (panel.loose) R.string.volume_reread_loose else R.string.volume_reread)
            }
            b.btnVolumeMarkRead.visibility = if (panel.unread.isEmpty()) View.GONE else View.VISIBLE
            b.btnVolumeDownload.visibility = if (panel.missing.isEmpty()) View.GONE else View.VISIBLE
        }

        private fun place(panel: VolumePanel) {
            if (placed) return
            placed = true
            val manager = b.rvVolumes.layoutManager as LinearLayoutManager
            val saved = savedScroll
            if (saved != null) {
                manager.onRestoreInstanceState(saved)
                return
            }
            val index = panel.cards.indexOfFirst { it.open }.coerceAtLeast(0)
            b.rvVolumes.post {
                val card = b.root.context.dp(VolumeCardsAdapter.CARD_DP)
                manager.scrollToPositionWithOffset(index, (b.rvVolumes.width - card) / 2 - b.rvVolumes.paddingStart)
            }
        }
    }
}
