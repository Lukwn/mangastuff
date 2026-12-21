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
data class MangaReaderSettings(
    val mode: ReaderMode = ReaderMode.CASCADE,
    val direction: ReadingDirection = ReadingDirection.RTL,
    val fit: PageFit = PageFit.FIT_SCREEN,
    val singleCover: Boolean = true,
)

@Serializable
data class MangaReaderOverride(
    val mode: ReaderMode? = null,
    val direction: ReadingDirection? = null,
    val fit: PageFit? = null,
    val singleCover: Boolean? = null,
)

@Serializable
data class ReaderSettingsState(
    val defaults: MangaReaderSettings = MangaReaderSettings(),
    val mangaOverrides: Map<Int, MangaReaderOverride> = emptyMap(),
    val preloadAhead: Int = 3,
    val tapZones: TapZones = TapZones.NORMAL,
    val keepScreenOn: Boolean = true,
    val volumeKeysNav: Boolean = true,
)

data class EffectiveReaderSettings(
    val mode: ReaderMode,
    val direction: ReadingDirection,
    val fit: PageFit,
    val singleCover: Boolean,
    val preloadAhead: Int,
    val tapZones: TapZones,
    val keepScreenOn: Boolean,
    val volumeKeysNav: Boolean,
)
