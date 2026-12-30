package com.lukwn.lectormanga.ui.reader

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.SeekBar
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.prefs.MangaReaderOverride
import com.lukwn.lectormanga.data.prefs.PageFit
import com.lukwn.lectormanga.data.prefs.ReaderBackground
import com.lukwn.lectormanga.data.prefs.ReaderMode
import com.lukwn.lectormanga.data.prefs.ReadingDirection
import com.lukwn.lectormanga.data.prefs.ScreenOrientationLock
import com.lukwn.lectormanga.data.prefs.TapZones
import com.lukwn.lectormanga.databinding.SheetReaderSettingsBinding
import com.lukwn.lectormanga.ui.cast.CastSheet
import com.lukwn.lectormanga.ui.widget.SheetFragment

class ReaderSettingsSheet : SheetFragment() {

    private var _binding: SheetReaderSettingsBinding? = null
    private val binding get() = _binding!!

    private var mangaId: Int = 0
    private var scopeManga: Boolean = true
    private var isRefreshing: Boolean = false
    var onSettingsChanged: (() -> Unit)? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        mangaId = arguments?.getInt(ARG_MANGA_ID) ?: 0
    }

    override fun onCreateContent(inflater: LayoutInflater, parent: ViewGroup): View {
        _binding = SheetReaderSettingsBinding.inflate(inflater, parent, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val prefs = (requireActivity().application as LectorMangaApp).container.prefs
        if (mangaId <= 0) {
            scopeManga = false
            binding.scopeGroup.visibility = View.GONE
        }
        refreshUi()

        binding.scopeGroup.onChecked = { id ->
            scopeManga = id == R.id.chip_scope_manga
            refreshUi()
        }

        binding.modeGroup.onChecked = { id ->
            val mode = when (id) {
                R.id.chip_mode_single -> ReaderMode.SINGLE_PAGE
                R.id.chip_mode_double -> ReaderMode.DOUBLE_PAGE
                else -> ReaderMode.CASCADE
            }
            updateScoped(prefs) { cur -> cur.copy(mode = mode) }
        }

        binding.dirGroup.onChecked = { id ->
            val dir = if (id == R.id.chip_dir_ltr) ReadingDirection.LTR else ReadingDirection.RTL
            updateScoped(prefs) { cur -> cur.copy(direction = dir) }
        }

        binding.fitGroup.onChecked = { id ->
            val fit = when (id) {
                R.id.chip_fit_width -> PageFit.FIT_WIDTH
                R.id.chip_fit_height -> PageFit.FIT_HEIGHT
                else -> PageFit.FIT_SCREEN
            }
            updateScoped(prefs) { cur -> cur.copy(fit = fit) }
        }

        binding.switchSingleCover.setOnCheckedChangeListener { _, isChecked ->
            if (isRefreshing) return@setOnCheckedChangeListener
            updateScoped(prefs) { cur -> cur.copy(singleCover = isChecked) }
        }

        binding.switchTrimMargins.setOnCheckedChangeListener { _, isChecked ->
            if (isRefreshing) return@setOnCheckedChangeListener
            updateScoped(prefs) { cur -> cur.copy(trimMargins = isChecked) }
        }

        binding.switchZoomWide.setOnCheckedChangeListener { _, isChecked ->
            if (isRefreshing) return@setOnCheckedChangeListener
            updateScoped(prefs) { cur -> cur.copy(zoomWide = isChecked) }
        }

        binding.btnCast.visibility = if (mangaId > 0) View.VISIBLE else View.GONE
        binding.btnCast.setOnClickListener {
            // Over the reader, not over this sheet.
            CastSheet.show(parentFragmentManager, mangaId)
            dismiss()
        }

        binding.bgGroup.onChecked = { id ->
            val bg = when (id) {
                R.id.chip_bg_gray -> ReaderBackground.DARK_GRAY
                R.id.chip_bg_white -> ReaderBackground.WHITE
                else -> ReaderBackground.BLACK
            }
            prefs.readerSettings = prefs.readerSettings.copy(background = bg)
            onSettingsChanged?.invoke()
        }

        binding.gapGroup.onChecked = { id ->
            val gapDp = when (id) {
                R.id.chip_gap_small -> 8
                R.id.chip_gap_large -> 16
                else -> 0
            }
            prefs.readerSettings = prefs.readerSettings.copy(cascadeGapDp = gapDp)
            onSettingsChanged?.invoke()
        }

        binding.orientationGroup.onChecked = { id ->
            val lock = when (id) {
                R.id.chip_orient_portrait -> ScreenOrientationLock.PORTRAIT
                R.id.chip_orient_landscape -> ScreenOrientationLock.LANDSCAPE
                else -> ScreenOrientationLock.AUTO
            }
            prefs.readerSettings = prefs.readerSettings.copy(orientationLock = lock)
            onSettingsChanged?.invoke()
        }

        binding.dimSeek.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                val pct = (progress * 5).coerceIn(0, 70)
                binding.dimLabel.text = "Atenuación nocturna: $pct%"
                if (fromUser && !isRefreshing) {
                    prefs.readerSettings = prefs.readerSettings.copy(dimOverlayPercent = pct)
                    onSettingsChanged?.invoke()
                }
            }
            override fun onStartTrackingTouch(seekBar: SeekBar?) {}
            override fun onStopTrackingTouch(seekBar: SeekBar?) {}
        })

        binding.preloadSeek.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                val count = progress + 1
                binding.preloadLabel.text = "Páginas precargadas: $count"
                if (fromUser && !isRefreshing) {
                    prefs.readerSettings = prefs.readerSettings.copy(preloadAhead = count)
                    onSettingsChanged?.invoke()
                }
            }
            override fun onStartTrackingTouch(seekBar: SeekBar?) {}
            override fun onStopTrackingTouch(seekBar: SeekBar?) {}
        })

        binding.tapGroup.onChecked = { id ->
            val zones = when (id) {
                R.id.chip_tap_inverted -> TapZones.INVERTED
                R.id.chip_tap_disabled -> TapZones.DISABLED
                else -> TapZones.NORMAL
            }
            prefs.readerSettings = prefs.readerSettings.copy(tapZones = zones)
            onSettingsChanged?.invoke()
        }

        binding.switchPageTransitions.setOnCheckedChangeListener { _, isChecked ->
            if (isRefreshing) return@setOnCheckedChangeListener
            prefs.readerSettings = prefs.readerSettings.copy(pageTransitions = isChecked)
            onSettingsChanged?.invoke()
        }

        binding.switchShowPageNumber.setOnCheckedChangeListener { _, isChecked ->
            if (isRefreshing) return@setOnCheckedChangeListener
            prefs.readerSettings = prefs.readerSettings.copy(showPageNumber = isChecked)
            onSettingsChanged?.invoke()
        }

        binding.switchKeepScreen.setOnCheckedChangeListener { _, isChecked ->
            if (isRefreshing) return@setOnCheckedChangeListener
            prefs.readerSettings = prefs.readerSettings.copy(keepScreenOn = isChecked)
            onSettingsChanged?.invoke()
        }

        binding.switchVolumeKeys.setOnCheckedChangeListener { _, isChecked ->
            if (isRefreshing) return@setOnCheckedChangeListener
            prefs.readerSettings = prefs.readerSettings.copy(volumeKeysNav = isChecked)
            binding.switchInvertVolumeKeys.isEnabled = isChecked
            onSettingsChanged?.invoke()
        }

        binding.switchInvertVolumeKeys.setOnCheckedChangeListener { _, isChecked ->
            if (isRefreshing) return@setOnCheckedChangeListener
            prefs.readerSettings = prefs.readerSettings.copy(invertVolumeKeys = isChecked)
            onSettingsChanged?.invoke()
        }

        binding.btnResetManga.setOnClickListener {
            val state = prefs.readerSettings
            prefs.readerSettings = state.copy(mangaOverrides = state.mangaOverrides - mangaId)
            refreshUi()
            onSettingsChanged?.invoke()
        }
    }

    private fun refreshUi() {
        isRefreshing = true
        try {
            val prefs = (requireActivity().application as LectorMangaApp).container.prefs
            val state = prefs.readerSettings
            val eff = if (scopeManga) prefs.effectiveReaderSettings(mangaId) else prefs.effectiveReaderSettings(-1)

            binding.btnResetManga.visibility = if (scopeManga && state.mangaOverrides.containsKey(mangaId)) View.VISIBLE else View.GONE

            binding.scopeGroup.check(if (scopeManga) R.id.chip_scope_manga else R.id.chip_scope_default)
            binding.modeGroup.check(
                when (eff.mode) {
                    ReaderMode.CASCADE -> R.id.chip_mode_cascade
                    ReaderMode.SINGLE_PAGE -> R.id.chip_mode_single
                    ReaderMode.DOUBLE_PAGE -> R.id.chip_mode_double
                },
            )
            binding.dirGroup.check(if (eff.direction == ReadingDirection.LTR) R.id.chip_dir_ltr else R.id.chip_dir_rtl)
            binding.fitGroup.check(
                when (eff.fit) {
                    PageFit.FIT_SCREEN -> R.id.chip_fit_screen
                    PageFit.FIT_WIDTH -> R.id.chip_fit_width
                    PageFit.FIT_HEIGHT -> R.id.chip_fit_height
                },
            )
            binding.switchSingleCover.isChecked = eff.singleCover
            binding.switchTrimMargins.isChecked = eff.trimMargins
            binding.switchZoomWide.isChecked = eff.zoomWide

            binding.bgGroup.check(
                when (state.background) {
                    ReaderBackground.BLACK -> R.id.chip_bg_black
                    ReaderBackground.DARK_GRAY -> R.id.chip_bg_gray
                    ReaderBackground.WHITE -> R.id.chip_bg_white
                },
            )
            binding.gapGroup.check(
                when {
                    state.cascadeGapDp >= 12 -> R.id.chip_gap_large
                    state.cascadeGapDp > 0 -> R.id.chip_gap_small
                    else -> R.id.chip_gap_none
                },
            )
            binding.orientationGroup.check(
                when (state.orientationLock) {
                    ScreenOrientationLock.AUTO -> R.id.chip_orient_auto
                    ScreenOrientationLock.PORTRAIT -> R.id.chip_orient_portrait
                    ScreenOrientationLock.LANDSCAPE -> R.id.chip_orient_landscape
                },
            )
            val dimPct = state.dimOverlayPercent.coerceIn(0, 70)
            binding.dimSeek.progress = dimPct / 5
            binding.dimLabel.text = "Atenuación nocturna: $dimPct%"

            binding.preloadSeek.progress = (state.preloadAhead - 1).coerceIn(0, 4)
            binding.preloadLabel.text = "Páginas precargadas: ${state.preloadAhead}"
            binding.tapGroup.check(
                when (state.tapZones) {
                    TapZones.NORMAL -> R.id.chip_tap_normal
                    TapZones.INVERTED -> R.id.chip_tap_inverted
                    TapZones.DISABLED -> R.id.chip_tap_disabled
                },
            )
            binding.switchPageTransitions.isChecked = state.pageTransitions
            binding.switchShowPageNumber.isChecked = state.showPageNumber
            binding.switchKeepScreen.isChecked = state.keepScreenOn
            binding.switchVolumeKeys.isChecked = state.volumeKeysNav
            binding.switchInvertVolumeKeys.isChecked = state.invertVolumeKeys
            binding.switchInvertVolumeKeys.isEnabled = state.volumeKeysNav
        } finally {
            isRefreshing = false
        }
    }

    private fun updateScoped(
        prefs: com.lukwn.lectormanga.data.prefs.AppPrefs,
        transform: (MangaReaderOverride) -> MangaReaderOverride,
    ) {
        val state = prefs.readerSettings
        if (scopeManga && mangaId > 0) {
            val current = state.mangaOverrides[mangaId] ?: MangaReaderOverride()
            prefs.readerSettings = state.copy(
                mangaOverrides = state.mangaOverrides + (mangaId to transform(current)),
            )
            binding.btnResetManga.visibility = View.VISIBLE
        } else {
            val updated = transform(
                MangaReaderOverride(
                    mode = state.defaults.mode,
                    direction = state.defaults.direction,
                    fit = state.defaults.fit,
                    singleCover = state.defaults.singleCover,
                    trimMargins = state.defaults.trimMargins,
                    zoomWide = state.defaults.zoomWide,
                ),
            )
            prefs.readerSettings = state.copy(
                defaults = state.defaults.copy(
                    mode = updated.mode ?: state.defaults.mode,
                    direction = updated.direction ?: state.defaults.direction,
                    fit = updated.fit ?: state.defaults.fit,
                    singleCover = updated.singleCover ?: state.defaults.singleCover,
                    trimMargins = updated.trimMargins ?: state.defaults.trimMargins,
                    zoomWide = updated.zoomWide ?: state.defaults.zoomWide,
                ),
            )
        }
        onSettingsChanged?.invoke()
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }

    companion object {
        private const val ARG_MANGA_ID = "manga_id"

        fun newInstance(mangaId: Int): ReaderSettingsSheet = ReaderSettingsSheet().apply {
            arguments = Bundle().apply { putInt(ARG_MANGA_ID, mangaId) }
        }
    }
}
