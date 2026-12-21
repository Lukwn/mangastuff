package com.lukwn.lectormanga.ui.reader

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.SeekBar
import com.google.android.material.bottomsheet.BottomSheetDialogFragment
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.prefs.MangaReaderOverride
import com.lukwn.lectormanga.data.prefs.PageFit
import com.lukwn.lectormanga.data.prefs.ReaderMode
import com.lukwn.lectormanga.data.prefs.ReadingDirection
import com.lukwn.lectormanga.data.prefs.TapZones
import com.lukwn.lectormanga.databinding.SheetReaderSettingsBinding

class ReaderSettingsSheet : BottomSheetDialogFragment() {

    private var _binding: SheetReaderSettingsBinding? = null
    private val binding get() = _binding!!

    private var mangaId: Int = 0
    private var scopeManga: Boolean = true
    var onSettingsChanged: (() -> Unit)? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        mangaId = arguments?.getInt(ARG_MANGA_ID) ?: 0
    }

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = SheetReaderSettingsBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val prefs = (requireActivity().application as LectorMangaApp).container.prefs
        if (mangaId <= 0) {
            scopeManga = false
            binding.scopeGroup.visibility = View.GONE
        }
        refreshUi()

        binding.scopeGroup.addOnButtonCheckedListener { _, checkedId, isChecked ->
            if (!isChecked) return@addOnButtonCheckedListener
            scopeManga = checkedId == R.id.btn_scope_manga
            refreshUi()
        }

        binding.modeGroup.setOnCheckedStateChangeListener { _, checkedIds ->
            val mode = when (checkedIds.firstOrNull()) {
                R.id.chip_mode_single -> ReaderMode.SINGLE_PAGE
                R.id.chip_mode_double -> ReaderMode.DOUBLE_PAGE
                else -> ReaderMode.CASCADE
            }
            updateScoped(prefs) { cur -> cur.copy(mode = mode) }
        }

        binding.dirGroup.setOnCheckedStateChangeListener { _, checkedIds ->
            val dir = if (checkedIds.firstOrNull() == R.id.chip_dir_ltr) ReadingDirection.LTR else ReadingDirection.RTL
            updateScoped(prefs) { cur -> cur.copy(direction = dir) }
        }

        binding.fitGroup.setOnCheckedStateChangeListener { _, checkedIds ->
            val fit = when (checkedIds.firstOrNull()) {
                R.id.chip_fit_width -> PageFit.FIT_WIDTH
                R.id.chip_fit_height -> PageFit.FIT_HEIGHT
                else -> PageFit.FIT_SCREEN
            }
            updateScoped(prefs) { cur -> cur.copy(fit = fit) }
        }

        binding.switchSingleCover.setOnCheckedChangeListener { _, isChecked ->
            updateScoped(prefs) { cur -> cur.copy(singleCover = isChecked) }
        }

        binding.preloadSeek.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                val count = progress + 1
                binding.preloadLabel.text = "Páginas precargadas: $count"
                if (fromUser) {
                    prefs.readerSettings = prefs.readerSettings.copy(preloadAhead = count)
                    onSettingsChanged?.invoke()
                }
            }
            override fun onStartTrackingTouch(seekBar: SeekBar?) {}
            override fun onStopTrackingTouch(seekBar: SeekBar?) {}
        })

        binding.tapGroup.setOnCheckedStateChangeListener { _, checkedIds ->
            val zones = when (checkedIds.firstOrNull()) {
                R.id.chip_tap_inverted -> TapZones.INVERTED
                R.id.chip_tap_disabled -> TapZones.DISABLED
                else -> TapZones.NORMAL
            }
            prefs.readerSettings = prefs.readerSettings.copy(tapZones = zones)
            onSettingsChanged?.invoke()
        }

        binding.switchKeepScreen.setOnCheckedChangeListener { _, isChecked ->
            prefs.readerSettings = prefs.readerSettings.copy(keepScreenOn = isChecked)
            onSettingsChanged?.invoke()
        }

        binding.switchVolumeKeys.setOnCheckedChangeListener { _, isChecked ->
            prefs.readerSettings = prefs.readerSettings.copy(volumeKeysNav = isChecked)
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
        val prefs = (requireActivity().application as LectorMangaApp).container.prefs
        val state = prefs.readerSettings
        val eff = if (scopeManga) prefs.effectiveReaderSettings(mangaId) else prefs.effectiveReaderSettings(-1)

        binding.btnResetManga.visibility = if (scopeManga && state.mangaOverrides.containsKey(mangaId)) View.VISIBLE else View.GONE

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
        binding.preloadSeek.progress = (state.preloadAhead - 1).coerceIn(0, 4)
        binding.preloadLabel.text = "Páginas precargadas: ${state.preloadAhead}"
        binding.tapGroup.check(
            when (state.tapZones) {
                TapZones.NORMAL -> R.id.chip_tap_normal
                TapZones.INVERTED -> R.id.chip_tap_inverted
                TapZones.DISABLED -> R.id.chip_tap_disabled
            },
        )
        binding.switchKeepScreen.isChecked = state.keepScreenOn
        binding.switchVolumeKeys.isChecked = state.volumeKeysNav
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
                ),
            )
            prefs.readerSettings = state.copy(
                defaults = state.defaults.copy(
                    mode = updated.mode ?: state.defaults.mode,
                    direction = updated.direction ?: state.defaults.direction,
                    fit = updated.fit ?: state.defaults.fit,
                    singleCover = updated.singleCover ?: state.defaults.singleCover,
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
