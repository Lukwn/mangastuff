package com.lukwn.lectormanga.ui.ending

import android.animation.ValueAnimator
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.util.TypedValue
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updateLayoutParams
import androidx.core.view.updatePadding
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.ConcatAdapter
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.clips.Clip
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.network.MangaDetail
import com.lukwn.lectormanga.databinding.ActivityEndingBinding
import com.lukwn.lectormanga.databinding.ItemEndingClipsBinding
import com.lukwn.lectormanga.databinding.ItemEndingFooterBinding
import com.lukwn.lectormanga.databinding.ItemEndingFriezeBinding
import com.lukwn.lectormanga.databinding.ItemEndingNextBinding
import com.lukwn.lectormanga.databinding.ItemEndingOpeningBinding
import com.lukwn.lectormanga.databinding.ItemEndingSentenceBinding
import com.lukwn.lectormanga.ui.clips.ClipRowView
import com.lukwn.lectormanga.ui.clips.ClipsActivity
import com.lukwn.lectormanga.ui.clips.WallRow
import com.lukwn.lectormanga.ui.clips.layoutWall
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.common.loadCover
import com.lukwn.lectormanga.ui.covers.CoverChange
import com.lukwn.lectormanga.ui.covers.localesOf
import com.lukwn.lectormanga.ui.home.DiscoverPreviewSheet
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import com.lukwn.lectormanga.ui.widget.CoverView
import com.lukwn.lectormanga.ui.widget.ViewAdapter
import kotlin.math.roundToInt
import kotlinx.coroutines.launch

/** The closing page of a series that has been read to the end. */
class EndingActivity : FragmentActivity() {

    private lateinit var binding: ActivityEndingBinding
    private lateinit var model: EndingModel
    private val container get() = (application as LectorMangaApp).container
    private val coverChange = CoverChange(this) { binding.notice }
    private val sections = ConcatAdapter()

    private var mangaId = 0
    private var mangaTitle = ""
    private var justRead: Int? = null
    private var seenCovers = 0
    private var bottomBar = 0
    private var openingSize = Triple(0, 0, -1)

    /** How many of the sections, in order, are settled and on the page. */
    private var stage = 0
    private var opening: ItemEndingOpeningBinding? = null
    private var shownArt: Art? = null
    private var next: ItemEndingNextBinding? = null
    private var shownPicks: Picks? = null
    private var nextAdapter: ViewAdapter? = null
    private var footer: ViewAdapter? = null
    private var clipRows: ClipRows? = null
    private var left = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        mangaId = intent.getIntExtra(EXTRA_MANGA_ID, 0)
        mangaTitle = intent.getStringExtra(EXTRA_TITLE).orEmpty()
        justRead = if (intent.hasExtra(EXTRA_JUST_READ)) intent.getIntExtra(EXTRA_JUST_READ, 0) else null
        seenCovers = container.ownCovers.changes.value

        binding = ActivityEndingBinding.inflate(layoutInflater)
        setContentView(binding.root)
        edgeToEdge()
        binding.btnStatusBack.setOnClickListener { finish() }
        binding.list.layoutManager = LinearLayoutManager(this)
        binding.list.itemAnimator = null
        binding.list.adapter = sections
        binding.list.addOnLayoutChangeListener { view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
            if (right - left != oldRight - oldLeft) view.post { clipRows?.fit(right - left) }
            if (right - left != oldRight - oldLeft || bottom - top != oldBottom - oldTop) view.post { layoutOpening() }
        }

        model = ViewModelProvider(this)[EndingModel::class.java]
        model.start(application, mangaId, justRead)
        binding.btnRetry.setOnClickListener { model.load() }
        // At once, so that after a rotation the list finds its sections and keeps its place.
        render(model.state.value)

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch { model.state.collect(::render) }
                launch {
                    container.ownCovers.changes.collect { covers ->
                        if (covers == seenCovers) return@collect
                        seenCovers = covers
                        model.reloadManga()
                    }
                }
            }
        }
    }

    private fun edgeToEdge() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        WindowInsetsHelper.setupDarkSystemBars(this, binding.root)
        ViewCompat.setOnApplyWindowInsetsListener(binding.root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            bottomBar = bars.bottom
            // The art goes under the status bar; nothing ends under the other one.
            binding.list.updatePadding(left = bars.left, right = bars.right, bottom = bars.bottom)
            binding.notice.updateLayoutParams<ViewGroup.MarginLayoutParams> { bottomMargin = bars.bottom }
            layoutOpening()
            insets
        }
    }

    private fun render(state: EndingState) {
        if (left) return
        val manga = state.manga
        val chapters = state.chapters
        if (manga == null || chapters == null) {
            val failed = state.error != null
            binding.status.visibility = View.VISIBLE
            binding.statusText.text =
                if (failed) getString(R.string.ending_load_failed, state.error) else getString(R.string.ending_loading)
            binding.btnRetry.visibility = if (failed) View.VISIBLE else View.GONE
            binding.btnStatusBack.visibility = binding.btnRetry.visibility
            return
        }
        if (!isSeriesFinished(manga.status, chapters, justRead)) {
            left = true
            openFicha()
            return
        }
        binding.status.visibility = View.GONE

        if (stage == 0) {
            stage = 1
            addOpening(manga)
            addSentence(chapters)
        }
        bindOpening(state)
        if (stage == 1 && state.volumes != null) {
            stage = 2
            addFrieze(state, chapters)
        }
        val clips = state.clips
        if (stage == 2 && clips != null) {
            stage = 3
            addClips(manga, chapters, clips)
        }
        if (stage == 3 && state.picks != null) {
            stage = 4
            addNext()
            addFooter(manga, chapters)
        }
        bindNext(state.picks)
    }

    private fun addOpening(manga: MangaDetail) {
        val b = ItemEndingOpeningBinding.inflate(layoutInflater, binding.list, false)
        opening = b
        shownArt = null
        openingSize = Triple(0, 0, -1)

        b.art.contentDescription = getString(R.string.ending_art, manga.title)
        b.fin.text = getString(R.string.ending_fin)
        b.btnFicha.setOnClickListener { openFicha() }
        layoutOpening()

        if (!model.entered && ValueAnimator.areAnimatorsEnabled()) {
            b.words.alpha = 0f
            b.words.translationY = dp(24).toFloat()
            b.words.animate().alpha(1f).translationY(0f).setDuration(400)
        }
        model.entered = true
        sections.addAdapter(ViewAdapter(b.root))
    }

    private fun layoutOpening() {
        val b = opening ?: return
        val metrics = resources.displayMetrics
        val width = (binding.list.width - binding.list.paddingLeft - binding.list.paddingRight)
            .takeIf { it > 0 } ?: metrics.widthPixels
        val screen = binding.root.height.takeIf { it > 0 } ?: metrics.heightPixels
        val size = Triple(width, screen, bottomBar)
        if (size == openingSize) return
        openingSize = size

        val wide = resources.configuration.screenWidthDp >= 600
        // At least 480dp, unless the screen is on its side and has less.
        val landscape = width > screen
        val height = if (landscape) screen else maxOf(screen, dp(480))
        b.root.minimumHeight = height
        b.creditBlock.updatePadding(bottom = dp(26) + bottomBar)

        b.art.maxScreenShare = 2f
        b.art.updateLayoutParams<android.widget.FrameLayout.LayoutParams> {
            this.width = if (wide) width / 2 else ViewGroup.LayoutParams.MATCH_PARENT
            this.height = if (wide) height else (height * 0.7f).roundToInt()
            gravity = android.view.Gravity.TOP or android.view.Gravity.END
        }
        // Leave room for the credit and the link even on a short phone on its side.
        val finRoom = (height - dp(200) - bottomBar).coerceAtLeast(dp(100)) * 0.75f
        b.fin.maxTextSize = minOf(width * if (wide) 0.57f else 0.62f, height * if (wide) 0.6f else 0.42f, finRoom)
        if (wide) {
            b.creditBlock.updateLayoutParams { this.width = width / 2 }
            b.fin.updateLayoutParams { this.width = (width * 0.8f).roundToInt() }
        }
    }

    private fun bindOpening(state: EndingState) {
        val b = opening ?: return
        val manga = state.manga ?: return
        val author = manga.author?.takeIf { it.isNotBlank() }
        val credit = if (author == null) {
            getString(R.string.ending_finished, manga.title)
        } else {
            getString(R.string.ending_finished_by, manga.title, author)
        }
        b.credit.text = SpannableStringBuilder(credit).apply {
            val start = credit.indexOf(manga.title)
            if (start >= 0) {
                val end = start + manga.title.length
                setSpan(ForegroundColorSpan(getColor(R.color.text_primary)), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                setSpan(android.text.style.StyleSpan(android.graphics.Typeface.BOLD), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        }
        val art = state.art ?: return
        if (art == shownArt) return
        shownArt = art
        b.art.show(container.suwayomiApi.resolveUrl(art.path), onError = if (art.fromVolume) model::artFailed else null)
    }

    private fun addSentence(chapters: List<Chapter>) {
        val b = ItemEndingSentenceBinding.inflate(layoutInflater, binding.list, false)
        val pieces = endingSentence(readCount(chapters, justRead), readingSpan(chapters, justRead, model.now), model.now)
        b.root.text = SpannableStringBuilder().apply {
            for (piece in pieces) {
                val start = length
                // Short pieces stay together; longer ones would not fit in a line of a phone.
                val together = piece.strong && piece.text.length <= MAX_UNBROKEN
                append(if (together) piece.text.replace(' ', '\u00a0') else piece.text)
                if (!piece.strong) setSpan(ForegroundColorSpan(WEAK), start, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        }
        sections.addAdapter(ViewAdapter(b.root))
    }

    private fun addFrieze(state: EndingState, chapters: List<Chapter>) {
        val volumes = state.volumes.orEmpty()
        val locale = localesOf(volumes).firstOrNull() ?: return
        val covered = volumes.filter { it.covers.isNotEmpty() }
        if (covered.count { volume -> volume.covers.any { it.locale == locale } } < 2) return

        val (readings, fastest) = volumeReadings(covered.map { it.chapters }, chapters, justRead, model.now)
        val images = covered.map { volume ->
            (volume.covers.firstOrNull { it.locale == locale } ?: volume.covers.first()).imageUrl
        }
        val b = ItemEndingFriezeBinding.inflate(layoutInflater, binding.list, false)
        fun show(index: Int) {
            b.volumeNumber.text = getString(R.string.ending_volume, covered[index].volume)
            b.volumeCaption.text = readings[index].caption.orEmpty()
        }
        val initial = (model.openVolume ?: fastest).coerceIn(0, covered.lastIndex)
        b.frieze.bind(
            descriptions = covered.mapIndexed { i, volume ->
                listOfNotNull(getString(R.string.ending_volume, volume.volume), readings[i].caption).joinToString(". ")
            },
            initial = initial,
            url = { index, size -> container.suwayomiApi.resolveUrl("${images[index]}?size=$size") },
        )
        b.frieze.onOpen = {
            model.openVolume = it
            show(it)
        }
        show(initial)
        sections.addAdapter(ViewAdapter(b.root))
    }

    private fun addClips(manga: MangaDetail, chapters: List<Chapter>, clips: List<Clip>) {
        if (clips.isEmpty()) return
        val ordered = inReadingOrder(clips, chapters)
        val wall = evenly(ordered, MAX_CLIPS)
        val heading = ItemEndingClipsBinding.inflate(layoutInflater, binding.list, false)
        if (ordered.size > wall.size) {
            heading.btnAllClips.visibility = View.VISIBLE
            heading.btnAllClips.text = getString(R.string.ending_all_clips, ordered.size)
            heading.btnAllClips.setOnClickListener { startActivity(ClipsActivity.createIntent(this)) }
        }
        val rows = ClipRows(
            wall,
            note = getString(R.string.ending_use_cover).takeIf { manga.inLibrary },
            onOpen = { clip -> if (manga.inLibrary) coverChange.open(mangaId, manga.title, clip.id) },
        )
        clipRows = rows
        rows.fit(binding.list.width.takeIf { it > 0 } ?: resources.displayMetrics.widthPixels)
        sections.addAdapter(ViewAdapter(heading.root))
        sections.addAdapter(rows)
    }

    private fun addNext() {
        val b = ItemEndingNextBinding.inflate(layoutInflater, binding.list, false)
        next = b
        shownPicks = null
    }

    /** Its contents change if something is hidden from the preview; the section goes with the last one. */
    private fun bindNext(picks: Picks?) {
        val b = next ?: return
        if (picks == null || picks == shownPicks) return
        shownPicks = picks
        val big = picks.big
        if (big == null) {
            nextAdapter?.let { sections.removeAdapter(it) }
            nextAdapter = null
            return
        }
        val owned = big.manga
        val available = resources.displayMetrics.widthPixels - 2 * resources.getDimensionPixelSize(R.dimen.gutter)
        b.bigCover.updateLayoutParams { width = minOf((available * 0.42f).roundToInt(), dp(230)) }
        b.bigCover.loadCover(null, coverFor(big))
        b.bigTitle.text = titleOf(big)
        b.bigReason.setText(
            when {
                big.continues && owned != null -> R.string.ending_next_continues_owned
                big.continues -> R.string.ending_next_continues
                owned != null -> R.string.ending_next_owned
                else -> R.string.ending_next_new
            },
        )
        b.btnBig.setText(if (owned != null) R.string.ending_start else R.string.ending_more)
        b.btnBig.setOnClickListener {
            if (owned == null) return@setOnClickListener preview(big)
            val first = owned.firstUnreadChapter
            startActivity(
                if (first == null) {
                    MangaDetailActivity.createIntent(this, owned.id, owned.title)
                } else {
                    ReaderActivity.createIntent(this, owned.id, owned.title, first.id)
                },
            )
        }

        b.rest.removeAllViews()
        val gap = dp(10)
        val width = minOf((available - 3 * gap) / 4, dp(170))
        picks.rest.forEachIndexed { index, pick -> b.rest.addView(smallPick(pick), smallParams(width, if (index == 0) 0 else gap)) }
        b.rest.visibility = if (picks.rest.isEmpty()) View.GONE else View.VISIBLE

        if (nextAdapter == null) {
            val adapter = ViewAdapter(b.root)
            nextAdapter = adapter
            // Before the links, if they are there already.
            val at = sections.adapters.indexOfFirst { it === footer }
            if (at < 0) sections.addAdapter(adapter) else sections.addAdapter(at, adapter)
        }
    }

    private fun smallParams(width: Int, start: Int) =
        LinearLayout.LayoutParams(width, LinearLayout.LayoutParams.WRAP_CONTENT).apply { marginStart = start }

    private fun smallPick(pick: Pick): View = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        val cover = CoverView(context)
        cover.loadCover(null, coverFor(pick))
        addView(cover, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        val name = TextView(context).apply {
            text = titleOf(pick)
            setTextColor(context.getColor(R.color.bg_app))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            maxLines = 3
            ellipsize = android.text.TextUtils.TruncateAt.END
            setPadding(0, dp(8), 0, 0)
        }
        addView(name)
        contentDescription = titleOf(pick)
        isFocusable = true
        setOnClickListener {
            val manga = pick.manga
            if (manga == null) preview(pick) else startActivity(MangaDetailActivity.createIntent(context, manga.id, manga.title))
        }
    }

    private fun titleOf(pick: Pick) = pick.manga?.title ?: pick.media.displayTitle()

    private fun coverFor(pick: Pick): String? =
        pick.manga?.cover?.let(container.suwayomiApi::resolveUrl)
            ?: pick.media.coverImage.extraLarge ?: pick.media.coverImage.large

    private fun preview(pick: Pick) {
        DiscoverPreviewSheet.show(supportFragmentManager, pick.media, inLibrary = false, onOpenSimilar = { media ->
            preview(Pick(media, null))
        })
    }

    private fun addFooter(manga: MangaDetail, chapters: List<Chapter>) {
        val b = ItemEndingFooterBinding.inflate(layoutInflater, binding.list, false)
        b.btnFooterCover.visibility = if (manga.inLibrary) View.VISIBLE else View.GONE
        b.btnFooterCover.setOnClickListener { coverChange.open(mangaId, manga.title) }
        val first = chapters.minByOrNull { it.sourceOrder }
        b.btnReread.visibility = if (first != null) View.VISIBLE else View.GONE
        b.btnReread.setOnClickListener {
            first?.let { startActivity(ReaderActivity.createIntent(this, mangaId, manga.title, it.id)) }
        }
        b.btnFooterFicha.setOnClickListener { openFicha() }
        footer = ViewAdapter(b.root).also { sections.addAdapter(it) }
    }

    /** The ficha may be under the reader: it is gone back to rather than opened again. */
    private fun openFicha() {
        startActivity(
            MangaDetailActivity.createIntent(this, mangaId, mangaTitle)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        )
        finish()
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).roundToInt()

    private inner class ClipRows(
        private val clips: List<Clip>,
        private val note: String?,
        private val onOpen: (Clip) -> Unit,
    ) : RecyclerView.Adapter<RecyclerView.ViewHolder>() {
        private var rows: List<WallRow<Clip>> = emptyList()
        private var width = 0

        @android.annotation.SuppressLint("NotifyDataSetChanged")
        fun fit(width: Int) {
            val usable = width - binding.list.paddingLeft - binding.list.paddingRight
            if (usable <= 0 || usable == this.width) return
            this.width = usable
            rows = layoutWall(clips, usable / resources.displayMetrics.density) { it.width.toFloat() / it.height }
            notifyDataSetChanged()
        }

        override fun getItemCount() = rows.size

        override fun getItemViewType(position: Int) = R.id.ending_clip_row

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
            val row = ClipRowView(parent.context)
            row.layoutParams = RecyclerView.LayoutParams(
                RecyclerView.LayoutParams.MATCH_PARENT,
                RecyclerView.LayoutParams.WRAP_CONTENT,
            )
            return object : RecyclerView.ViewHolder(row) {}
        }

        override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
            (holder.itemView as ClipRowView)
                .bind(rows[position], width, container.suwayomiApi::resolveUrl, onOpen, note = note)
        }
    }

    companion object {
        private const val EXTRA_MANGA_ID = "manga_id"
        private const val EXTRA_TITLE = "title"
        private const val EXTRA_JUST_READ = "just_read"
        /** Clippings on the wall; with more, they are taken evenly along the series. */
        private const val MAX_CLIPS = 24
        private const val MAX_UNBROKEN = 18
        /** White at 42 %. */
        private const val WEAK = 0x6BFAFAFA

        /** [justRead] is the chapter just finished, which may not be saved yet. */
        fun createIntent(context: Context, mangaId: Int, title: String, justRead: Int? = null): Intent =
            Intent(context, EndingActivity::class.java).apply {
                putExtra(EXTRA_MANGA_ID, mangaId)
                putExtra(EXTRA_TITLE, title)
                justRead?.let { putExtra(EXTRA_JUST_READ, it) }
            }
    }
}
