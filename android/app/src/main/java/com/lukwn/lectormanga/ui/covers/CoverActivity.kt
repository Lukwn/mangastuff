package com.lukwn.lectormanga.ui.covers

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Rect
import android.graphics.drawable.BitmapDrawable
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.widget.RadioButton
import android.widget.SeekBar
import android.widget.TextView
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.ConcatAdapter
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
import coil.imageLoader
import coil.request.ImageRequest
import coil.size.Scale
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.data.covers.ownCoverId
import com.lukwn.lectormanga.databinding.ActivityCoverBinding
import com.lukwn.lectormanga.databinding.PartCoverFrameBinding
import com.lukwn.lectormanga.databinding.PartCoverSourcesBinding
import com.lukwn.lectormanga.ui.clips.layoutWall
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.widget.ViewAdapter
import java.io.File
import kotlin.math.roundToInt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Picks a volume cover or a clipping, frames it and makes it the cover of the manga. */
class CoverActivity : FragmentActivity() {

    private lateinit var binding: ActivityCoverBinding
    private lateinit var frame: PartCoverFrameBinding
    private lateinit var sources: PartCoverSourcesBinding
    private lateinit var cells: CoverCellsAdapter
    private lateinit var model: CoverModel
    private val container get() = (application as LectorMangaApp).container

    private var mangaId = 0
    private var clipId: String? = null

    // What the user chose; kept when the screen is recreated.
    private var choice: CoverSource? = null
    private var framing = CENTRED
    private var pickedTab: Boolean? = null
    private var pickedLocale: String? = null

    /** What the frame is showing: the key of the choice, or null for the cover in use. */
    private var shownKey: String? = null
    private var shownFile: File? = null
    private var shownSample = 0
    private var requested: Pair<String, Double>? = null
    private var decoding: Job? = null
    private var currentUrl: String? = null
    /** Key of a picture that arrived but cannot be decoded. */
    private var unreadable: String? = null
    private var shownLocales: List<String>? = null
    private var spans = 1

    private val state get() = model.state.value
    private val showClips: Boolean
        get() = pickedTab ?: (clipId != null || (state.volumes?.isEmpty() == true && state.clips.isNotEmpty()))

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        mangaId = intent.getIntExtra(EXTRA_MANGA_ID, 0)
        clipId = intent.getStringExtra(EXTRA_CLIP_ID)
        savedInstanceState?.let {
            choice = CoverSource.restore(it)
            framing = Framing(it.getDouble(STATE_ZOOM, 1.0), it.getDouble(STATE_X, 0.5), it.getDouble(STATE_Y, 0.5))
            pickedTab = if (it.containsKey(STATE_CLIPS)) it.getBoolean(STATE_CLIPS) else null
            pickedLocale = it.getString(STATE_LOCALE)
        }
        binding = ActivityCoverBinding.inflate(layoutInflater)
        setContentView(binding.root)
        WindowInsetsHelper.applyEdgeToEdge(activity = this, root = binding.root)

        model = ViewModelProvider(this)[CoverModel::class.java]
        setUpList()
        setUpFrame()
        // What a screen reader announces.
        title = intent.getStringExtra(EXTRA_TITLE)
        model.start(application, mangaId)
        choice?.let { model.choose(it) }

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                model.state.collect { render() }
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        choice?.save(outState)
        outState.putDouble(STATE_ZOOM, framing.zoom)
        outState.putDouble(STATE_X, framing.x)
        outState.putDouble(STATE_Y, framing.y)
        pickedTab?.let { outState.putBoolean(STATE_CLIPS, it) }
        outState.putString(STATE_LOCALE, pickedLocale)
    }

    private fun setUpList() {
        val list = binding.list
        val layout = GridLayoutManager(this, 1)
        // Before the headers: they are inflated against the list, which asks it for the layout params.
        list.layoutManager = layout
        sources = PartCoverSourcesBinding.inflate(layoutInflater, list, false)
        cells = CoverCellsAdapter(
            resolveUrl = container.suwayomiApi::resolveUrl,
            onVolume = { pick(CoverSource.volume(it)) },
            onClip = { pick(CoverSource.clip(it)) },
        )
        // On a wide screen the frame is in the layout, beside the list.
        val beside = findViewById<View>(R.id.cover_frame_part)
        val headers = mutableListOf<View>()
        frame = if (beside != null) {
            PartCoverFrameBinding.bind(beside)
        } else {
            PartCoverFrameBinding.inflate(layoutInflater, list, false).also { headers += it.root }
        }
        headers += sources.root
        list.adapter = ConcatAdapter(headers.map { ViewAdapter(it) } + cells)
        list.itemAnimator = null
        layout.spanSizeLookup = object : GridLayoutManager.SpanSizeLookup() {
            override fun getSpanSize(position: Int): Int {
                val cell = position - headers.size
                return if (cell >= 0 && cells.isVolume(cell)) 1 else layout.spanCount
            }
        }
        list.addItemDecoration(object : RecyclerView.ItemDecoration() {
            override fun getItemOffsets(out: Rect, view: View, parent: RecyclerView, state: RecyclerView.State) {
                if (view !is VolumeTile) return
                val index = (view.layoutParams as GridLayoutManager.LayoutParams).spanIndex
                val gutter = resources.getDimensionPixelSize(R.dimen.gutter)
                val gap = (GAP_DP * resources.displayMetrics.density).roundToInt()
                // Every column gets the same width, with the page margin at the sides.
                val taken = (2f * gutter + (spans - 1) * gap) / spans
                out.left = (gutter + index * (gap - taken)).roundToInt()
                out.right = (taken - out.left).roundToInt()
                out.bottom = gap
            }
        })
        list.addOnLayoutChangeListener { view, left, _, right, _, oldLeft, _, oldRight, _ ->
            if (right - left != oldRight - oldLeft) view.post { render() }
        }

        sources.tabVolumes.setOnClickListener { selectTab(clips = false) }
        sources.tabClippings.setOnClickListener { selectTab(clips = true) }
        sources.languages.onChecked = { id ->
            pickedLocale = sources.languages.findViewById<View>(id).tag as String
            render()
        }
        sources.btnRetry.setOnClickListener {
            when {
                state.mangaError != null -> model.loadManga()
                showClips -> model.loadClips()
                else -> model.loadVolumes()
            }
        }
    }

    private fun setUpFrame() {
        frame.btnBack.setOnClickListener { finish() }
        frame.coverFrame.onFraming = {
            framing = it
            showZoom()
            decodeChoice()
        }
        frame.zoom.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(bar: SeekBar, progress: Int, fromUser: Boolean) {
                if (!fromUser) return
                framing = zoomTo(framing, MIN_ZOOM + progress / 100.0)
                frame.coverFrame.framing = framing
                decodeChoice()
            }

            override fun onStartTrackingTouch(bar: SeekBar) = Unit
            override fun onStopTrackingTouch(bar: SeekBar) = Unit
        })
        frame.btnUse.setOnClickListener {
            val manga = state.manga ?: return@setOnClickListener
            model.save(ownCoverId(manga.meta), framing)
        }
        frame.btnOriginal.setOnClickListener {
            val manga = state.manga ?: return@setOnClickListener
            model.save(ownCoverId(manga.meta), null)
        }
    }

    private fun selectTab(clips: Boolean) {
        pickedTab = clips
        render()
    }

    /** Pressed in the list, where the frame may have scrolled away. */
    private fun pick(source: CoverSource) {
        choose(source)
        if (choice?.key == source.key) binding.list.smoothScrollToPosition(0)
    }

    private fun choose(source: CoverSource) {
        if (state.save is SaveState.Saving) return
        if (source.key == choice?.key) {
            val again = unreadable == source.key
            if (!again && state.picture?.failed != true) return
            unreadable = null
            requested = null
            model.choose(source, retry = true)
            return
        }
        choice = source
        framing = CENTRED
        unreadable = null
        model.choose(source)
        render()
    }

    private fun render() {
        val state = state
        val saved = state.save
        if (saved is SaveState.Saved) {
            setResult(RESULT_OK, Intent().putExtra(EXTRA_MANGA_ID, mangaId).putExtra(EXTRA_PREVIOUS, saved.previous))
            finish()
            return
        }
        if (choice == null && clipId != null) {
            state.clips.firstOrNull { it.id == clipId }?.let { choose(CoverSource.clip(it)) }
        }
        renderTabs()
        renderSources()
        renderPicture()
        renderButtons()
    }

    private fun renderTabs() {
        val clips = showClips
        listOf(sources.tabVolumes to !clips, sources.tabClippings to clips).forEach { (tab, selected) ->
            tab.setTextColor(getColor(if (selected) R.color.text_primary else R.color.edge))
            tab.isSelected = selected
        }
    }

    private fun renderSources() {
        val state = state
        val clips = showClips
        val locales = state.volumes?.let(::localesOf).orEmpty()
        val locale = pickedLocale?.takeIf { it in locales } ?: locales.firstOrNull()
        showLanguages(locales.takeIf { !clips && it.size > 1 }.orEmpty(), locale)

        var status: String? = null
        var retry = false
        var shown = emptyList<CoverCell>()
        val error = state.mangaError
        if (error != null) {
            status = getString(R.string.cover_manga_failed, error)
            retry = true
        } else if (clips) {
            when {
                state.clips.isNotEmpty() -> shown = wall()
                !state.clipsLoaded -> status = getString(R.string.cover_clips_loading)
                state.clipsFailed -> {
                    status = getString(R.string.cover_clips_failed)
                    retry = true
                }
                else -> status = getString(R.string.cover_clips_empty)
            }
        } else {
            val volumes = state.volumes
            when {
                state.volumesFailed -> {
                    status = getString(R.string.cover_volumes_failed)
                    retry = true
                }
                volumes == null -> status = getString(R.string.cover_volumes_loading)
                locale == null -> status = getString(R.string.cover_volumes_empty)
                else -> shown = volumes.flatMap { volume ->
                    volume.covers.filter { it.locale == locale }.mapIndexed { edition, cover ->
                        CoverCell.Volume(
                            imageUrl = cover.imageUrl,
                            number = volume.volume,
                            label = if (edition == 0) {
                                getString(R.string.cover_volume, volume.volume)
                            } else {
                                getString(R.string.cover_volume_edition, volume.volume, edition + 1)
                            },
                            chosen = cover.imageUrl == choice?.key,
                        )
                    }
                }
            }
        }
        sources.status.visibility = if (status == null) View.GONE else View.VISIBLE
        sources.status.text = status
        sources.btnRetry.visibility = if (retry) View.VISIBLE else View.GONE
        setSpans()
        cells.submitList(shown)
    }

    private fun setSpans() {
        val width = binding.list.width
        if (width == 0) return
        val density = resources.displayMetrics.density
        val cell = resources.getDimension(R.dimen.cover_cell_min) / density
        val gutter = resources.getDimension(R.dimen.gutter) / density
        val wanted = ((width / density - 2 * gutter + GAP_DP) / (cell + GAP_DP)).toInt().coerceAtLeast(2)
        if (wanted == spans) return
        spans = wanted
        (binding.list.layoutManager as GridLayoutManager).spanCount = wanted
        binding.list.invalidateItemDecorations()
    }

    private fun wall(): List<CoverCell> {
        val width = binding.list.width
        val chosen = choice?.key?.removePrefix("clip:")
        return layoutWall(state.clips, width / resources.displayMetrics.density) {
            it.width.coerceAtLeast(1).toFloat() / it.height.coerceAtLeast(1)
        }.map { row -> CoverCell.Wall(row, width, chosen.takeIf { id -> row.boxes.any { it.item.id == id } }) }
    }

    private fun showLanguages(locales: List<String>, selected: String?) {
        val group = sources.languages
        group.visibility = if (locales.isEmpty()) View.GONE else View.VISIBLE
        if (locales.isEmpty() || locales == shownLocales) return
        shownLocales = locales
        group.removeAllViews()
        locales.forEach { locale ->
            val chip = RadioButton(this, null, 0, R.style.Chip).apply {
                id = View.generateViewId()
                tag = locale
                text = localeLabel(locale)
                isChecked = locale == selected
            }
            group.addView(chip, ViewGroup.LayoutParams.WRAP_CONTENT, resources.getDimensionPixelSize(R.dimen.chip_height))
        }
    }

    private fun renderPicture() {
        val chosen = choice
        if (chosen == null) {
            showCurrent()
        } else {
            decodeChoice()
        }
        // What was on screen stays until the new one is ready, but only that one is framed.
        val ready = chosen != null && shownKey == chosen.key
        frame.coverFrame.framing = if (ready) framing else CENTRED
        frame.coverFrame.movable = ready
        frame.zoom.isEnabled = ready
        frame.zoom.alpha = if (ready) 1f else 0.4f
        showZoom()
    }

    private fun showZoom() {
        frame.zoom.progress = ((frame.coverFrame.framing.zoom - MIN_ZOOM) * 100).roundToInt()
    }

    private fun showCurrent() {
        val manga = state.manga ?: return
        val url = container.suwayomiApi.resolveUrl(manga.cover) ?: return
        if (url == currentUrl) return
        currentUrl = url
        val height = CoverFrameView.preferredHeight(resources)
        lifecycleScope.launch {
            val request = ImageRequest.Builder(this@CoverActivity)
                .data(url)
                .size(height * 2 / 3, height)
                .scale(Scale.FILL)
                .allowHardware(false)
                .build()
            val bitmap = (imageLoader.execute(request).drawable as? BitmapDrawable)?.bitmap
            if (choice == null) frame.coverFrame.picture = bitmap
        }
    }

    private fun decodeChoice() {
        val key = choice?.key ?: return
        val file = state.picture?.takeIf { it.key == key }?.file ?: return
        val zoom = framing.zoom
        if (requested == file.path to zoom) return
        requested = file.path to zoom
        decoding?.cancel()
        val height = CoverFrameView.preferredHeight(resources)
        val current = shownSample.takeIf { shownFile == file }
        decoding = lifecycleScope.launch {
            var bitmap: Bitmap? = null
            var sample = 0
            try {
                withContext(Dispatchers.Default) {
                    sample = sampleFor(pictureSize(file), height * 2 / 3, zoom)
                    if (sample != current) bitmap = decodePicture(file, sample)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                unreadable = key
                renderButtons()
                return@launch
            }
            val decoded = bitmap ?: return@launch
            frame.coverFrame.picture = decoded
            shownKey = key
            shownFile = file
            shownSample = sample
            unreadable = null
            renderPicture()
            renderButtons()
        }
    }

    private fun renderButtons() {
        val state = state
        val saving = state.save is SaveState.Saving
        val chosen = choice
        frame.btnUse.isEnabled = !saving && state.manga != null && chosen != null && shownKey == chosen.key
        frame.btnUse.text = getString(if (saving) R.string.cover_saving else R.string.cover_use)
        frame.btnOriginal.visibility =
            if (state.manga?.let { ownCoverId(it.meta) }.isNullOrEmpty()) View.GONE else View.VISIBLE
        frame.btnOriginal.isEnabled = !saving

        val picture = state.picture
        val failed = chosen != null &&
            (unreadable == chosen.key || (picture?.key == chosen.key && picture.failed))
        val error = listOfNotNull(
            getString(R.string.cover_image_failed).takeIf { failed },
            (state.save as? SaveState.Failed)?.let { getString(R.string.cover_save_failed, it.message) },
        ).joinToString("\n")
        val view: TextView = frame.error
        view.visibility = if (error.isEmpty()) View.GONE else View.VISIBLE
        if (view.text.toString() != error) view.text = error
    }

    companion object {
        const val EXTRA_MANGA_ID = "manga_id"
        const val EXTRA_PREVIOUS = "previous_cover"
        private const val EXTRA_TITLE = "title"
        private const val EXTRA_CLIP_ID = "clip_id"
        private const val STATE_ZOOM = "zoom"
        private const val STATE_X = "x"
        private const val STATE_Y = "y"
        private const val STATE_CLIPS = "clips_tab"
        private const val STATE_LOCALE = "locale"
        private const val GAP_DP = 8

        fun createIntent(context: Context, mangaId: Int, title: String, clipId: String? = null): Intent =
            Intent(context, CoverActivity::class.java)
                .putExtra(EXTRA_MANGA_ID, mangaId)
                .putExtra(EXTRA_TITLE, title)
                .putExtra(EXTRA_CLIP_ID, clipId)
    }
}
