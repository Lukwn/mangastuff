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
}
