package com.lukwn.lectormanga.data.prefs

import kotlinx.serialization.Serializable

@Serializable
enum class ReaderMode {
    CASCADE,
    SINGLE_PAGE,
    DOUBLE_PAGE,
}

@Serializable
enum class ReadingDirection {
    RTL,
    LTR,
}

@Serializable
enum class PageFit {
    FIT_SCREEN,
    FIT_WIDTH,
    FIT_HEIGHT,
}

@Serializable
enum class TapZones {
    NORMAL,
    INVERTED,
    DISABLED,
}

@Serializable
enum class ReaderBackground(val colorInt: Int) {
    BLACK(0xFF000000.toInt()),
    DARK_GRAY(0xFF1C1C20.toInt()),
    WHITE(0xFFF4F4F6.toInt()),
}

@Serializable
enum class ScreenOrientationLock {
    AUTO,
    PORTRAIT,
    LANDSCAPE,
}

@Serializable
data class MangaReaderSettings(
    val mode: ReaderMode = ReaderMode.CASCADE,
    val direction: ReadingDirection = ReadingDirection.RTL,
    val fit: PageFit = PageFit.FIT_SCREEN,
    val singleCover: Boolean = true,
    /** Paged modes only. */
    val trimMargins: Boolean = true,
    /** Wide pages by halves, paged modes fitted to the screen only. */
    val zoomWide: Boolean = true,
)

@Serializable
data class MangaReaderOverride(
    val mode: ReaderMode? = null,
    val direction: ReadingDirection? = null,
    val fit: PageFit? = null,
    val singleCover: Boolean? = null,
    val trimMargins: Boolean? = null,
    val zoomWide: Boolean? = null,
)

@Serializable
data class ReaderSettingsState(
    val defaults: MangaReaderSettings = MangaReaderSettings(),
    val mangaOverrides: Map<Int, MangaReaderOverride> = emptyMap(),
    val preloadAhead: Int = 3,
    val tapZones: TapZones = TapZones.NORMAL,
    val keepScreenOn: Boolean = true,
    val volumeKeysNav: Boolean = true,
    val invertVolumeKeys: Boolean = false,
    val pageTransitions: Boolean = true,
    val background: ReaderBackground = ReaderBackground.BLACK,
    val showPageNumber: Boolean = false,
    val dimOverlayPercent: Int = 0,
    val cascadeGapDp: Int = 0,
    val orientationLock: ScreenOrientationLock = ScreenOrientationLock.AUTO,
)

data class EffectiveReaderSettings(
    val mode: ReaderMode,
    val direction: ReadingDirection,
    val fit: PageFit,
    val singleCover: Boolean,
    val trimMargins: Boolean,
    val zoomWide: Boolean,
    val preloadAhead: Int,
    val tapZones: TapZones,
    val keepScreenOn: Boolean,
    val volumeKeysNav: Boolean,
    val invertVolumeKeys: Boolean,
    val pageTransitions: Boolean,
    val background: ReaderBackground,
    val showPageNumber: Boolean,
    val dimOverlayPercent: Int,
    val cascadeGapDp: Int,
    val orientationLock: ScreenOrientationLock,
)
