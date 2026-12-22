package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.network.SuwayomiAuth
import java.util.Base64
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SuwayomiAuthTest {
    @Test
    fun detectsUnauthorizedGraphQLErrors() {
        assertTrue(SuwayomiAuth.isUnauthorizedGraphQLErrors(listOf("Exception: UnauthorizedException: no token")))
        assertTrue(SuwayomiAuth.isUnauthorizedGraphQLErrors(listOf("Unauthorized\n\tat foo.Bar")))
        assertFalse(SuwayomiAuth.isUnauthorizedGraphQLErrors(listOf("Network timeout")))
        assertFalse(SuwayomiAuth.isUnauthorizedGraphQLErrors(emptyList()))
    }

    @Test
    fun decodesJwtExpiryAndChecksStaleness() {
        val header = Base64.getUrlEncoder().withoutPadding().encodeToString("""{"alg":"HS256"}""".toByteArray())
        val expSec = 2_000_000_000L
        val payload = Base64.getUrlEncoder().withoutPadding().encodeToString("""{"exp":$expSec}""".toByteArray())
        val token = "$header.$payload.sig"

        assertEquals(expSec * 1000L, SuwayomiAuth.jwtExpiryMs(token))
        assertFalse(SuwayomiAuth.isTokenStale(token, skewMs = 60_000L, nowMs = (expSec - 120L) * 1000L))
        assertTrue(SuwayomiAuth.isTokenStale(token, skewMs = 60_000L, nowMs = (expSec - 30L) * 1000L))
        assertNull(SuwayomiAuth.jwtExpiryMs("not-a-jwt"))
    }

    @Test
    fun readsWhatTheAccountMayDo() {
        val admin = jwt("""{"sub":"1","roles":["ADMIN"],"permissions":[]}""")
        val reader = jwt("""{"sub":"2","roles":["USER"],"permissions":["ACCESS_NSFW"]}""")
        val downloader = jwt("""{"sub":"3","roles":["USER"],"permissions":["DOWNLOAD_CHAPTERS"]}""")
        val oldServer = jwt("""{"exp":2000000000}""")

        assertTrue(SuwayomiAuth.can(admin, "DOWNLOAD_CHAPTERS"))
        assertFalse(SuwayomiAuth.can(reader, "DOWNLOAD_CHAPTERS"))
        assertTrue(SuwayomiAuth.can(downloader, "DOWNLOAD_CHAPTERS"))
        for (token in listOf(oldServer, "access", null)) assertTrue(SuwayomiAuth.can(token, "DOWNLOAD_CHAPTERS"))
        assertEquals(2, SuwayomiAuth.tokenClaims(reader)?.userId)

        assertTrue(SuwayomiAuth.hasSettingsPassword(admin))
        assertTrue(SuwayomiAuth.hasSettingsPassword(oldServer))
        assertFalse(SuwayomiAuth.hasSettingsPassword(reader))
    }

    @Test
    fun explainsAForbiddenOperation() {
        val expected = "Tu cuenta no tiene permiso para hacer esto."
        assertEquals(expected, SuwayomiAuth.conciseErrorMessage("Forbidden"))
        assertEquals(
            expected,
            SuwayomiAuth.conciseErrorMessage("Exception while fetching data (/enqueueChapterDownloads) : Forbidden"),
        )
        assertEquals("Timed out", SuwayomiAuth.conciseErrorMessage("Timed out"))
    }

    private fun jwt(payload: String): String =
        "e30.${Base64.getUrlEncoder().withoutPadding().encodeToString(payload.toByteArray())}.sig"
}
