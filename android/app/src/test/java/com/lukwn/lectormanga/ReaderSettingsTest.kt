package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.prefs.ReaderBackground
import com.lukwn.lectormanga.data.prefs.ReaderMode
import com.lukwn.lectormanga.data.prefs.ReaderSettingsState
import com.lukwn.lectormanga.data.prefs.ReadingDirection
import com.lukwn.lectormanga.data.prefs.ScreenOrientationLock
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ReaderSettingsTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test
    fun legacyJsonDeserializesWithNewDefaults() {
        val legacy = """
            {
              "defaults": {"mode": "DOUBLE_PAGE", "direction": "RTL", "fit": "FIT_SCREEN", "singleCover": true},
              "mangaOverrides": {},
              "preloadAhead": 4,
              "tapZones": "NORMAL",
              "keepScreenOn": true,
              "volumeKeysNav": true
            }
        """.trimIndent()

        val decoded = json.decodeFromString<ReaderSettingsState>(legacy)
        assertEquals(ReaderMode.DOUBLE_PAGE, decoded.defaults.mode)
        assertEquals(ReadingDirection.RTL, decoded.defaults.direction)
        assertEquals(4, decoded.preloadAhead)
        assertTrue(decoded.pageTransitions)
        assertEquals(ReaderBackground.BLACK, decoded.background)
        assertFalse(decoded.showPageNumber)
        assertEquals(0, decoded.dimOverlayPercent)
        assertEquals(0, decoded.cascadeGapDp)
        assertEquals(ScreenOrientationLock.AUTO, decoded.orientationLock)
        assertFalse(decoded.invertVolumeKeys)
        assertTrue(decoded.defaults.trimMargins)
        assertTrue(decoded.defaults.zoomWide)
    }

    @Test
    fun anOverrideSavedBeforeTrimmingLeavesItToTheDefaults() {
        val saved = """{"mangaOverrides": {"3": {"mode": "SINGLE_PAGE"}}}"""
        val decoded = json.decodeFromString<ReaderSettingsState>(saved)
        assertNull(decoded.mangaOverrides.getValue(3).trimMargins)
        assertTrue(decoded.defaults.trimMargins)
        assertNull(decoded.mangaOverrides.getValue(3).zoomWide)
        assertTrue(decoded.defaults.zoomWide)
    }

    @Test
    fun updatedSettingsRoundTripCleanly() {
        val state = ReaderSettingsState(
            pageTransitions = false,
            background = ReaderBackground.DARK_GRAY,
            showPageNumber = true,
            dimOverlayPercent = 35,
            cascadeGapDp = 8,
            orientationLock = ScreenOrientationLock.LANDSCAPE,
            invertVolumeKeys = true,
        )
        val encoded = json.encodeToString(state)
        val decoded = json.decodeFromString<ReaderSettingsState>(encoded)
        assertEquals(state, decoded)
    }
}
