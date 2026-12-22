package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.update.UpdateVersionComparator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AppUpdaterTest {
    @Test
    fun parsesVersionCodeFromReleaseBody() {
        assertEquals(5, UpdateVersionComparator.parseVersionCodeFromBody("Cambios\n<!-- versionCode:5 -->"))
        assertEquals(12, UpdateVersionComparator.parseVersionCodeFromBody("versionCode = 12"))
        assertNull(UpdateVersionComparator.parseVersionCodeFromBody("Sin metadatos"))
    }

    @Test
    fun comparesSemverProperly() {
        assertTrue(UpdateVersionComparator.compareSemver("v1.2.0", "1.1.9") > 0)
        assertTrue(UpdateVersionComparator.compareSemver("1.10.0", "1.2.0") > 0)
        assertEquals(0, UpdateVersionComparator.compareSemver("v1.1.0", "1.1.0-debug"))
        assertTrue(UpdateVersionComparator.compareSemver("1.0.0", "1.1.0") < 0)
    }

    @Test
    fun detectsNewerReleaseUsingVersionCodeOrSemver() {
        assertTrue(
            UpdateVersionComparator.isNewer(
                currentVersionCode = 2,
                currentVersionName = "1.1.0",
                remoteVersionCode = 3,
                remoteVersionName = "1.1.0",
            ),
        )
        assertFalse(
            UpdateVersionComparator.isNewer(
                currentVersionCode = 2,
                currentVersionName = "1.1.0",
                remoteVersionCode = 2,
                remoteVersionName = "1.1.0",
            ),
        )
        assertTrue(
            UpdateVersionComparator.isNewer(
                currentVersionCode = 2,
                currentVersionName = "1.1.0",
                remoteVersionCode = null,
                remoteVersionName = "v1.2.0",
            ),
        )
        assertFalse(
            UpdateVersionComparator.isNewer(
                currentVersionCode = 2,
                currentVersionName = "1.1.0",
                remoteVersionCode = null,
                remoteVersionName = "v1.0.9",
            ),
        )
    }
}
