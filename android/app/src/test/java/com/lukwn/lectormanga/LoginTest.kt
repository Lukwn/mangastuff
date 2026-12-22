package com.lukwn.lectormanga

import androidx.test.core.app.ApplicationProvider
import com.lukwn.lectormanga.data.network.GraphQlException
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The password and the session only travel to the user's own server. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class LoginTest {
    private val container get() = ApplicationProvider.getApplicationContext<LectorMangaApp>().container
    private val typed = MockWebServer()
    private val elsewhere = MockWebServer()

    @Before
    fun setUp() {
        typed.start()
        elsewhere.start()
    }

    @After
    fun tearDown() {
        container.db.closeOnceOpen()
        typed.shutdown()
        elsewhere.shutdown()
    }

    private val typedUrl get() = typed.url("/").toString().trimEnd('/')

    private fun login(url: String) = runBlocking {
        runCatching { container.suwayomiApi.login("reader", "s3cret-pass", baseUrlOverride = url) }
    }

    private fun redirect(code: Int) =
        MockResponse().setResponseCode(code).setHeader("Location", elsewhere.url("/api/graphql"))

    private fun json(body: String) = MockResponse().setBody(body)

    /** Everything [typed] received, checking that nothing reached [elsewhere]. */
    private fun bodiesSent(): List<String> {
        assertEquals(0, elsewhere.requestCount)
        return List(typed.requestCount) { typed.takeRequest().body.readUtf8() }
    }

    private fun assertRejectedWithoutPassword(result: Result<*>) {
        val message = result.exceptionOrNull()?.message.orEmpty()
        assertTrue(message, message.contains("no es un servidor de Lector Manga"))
        val sent = bodiesSent()
        assertEquals(1, sent.size)
        assertFalse(sent.any { "s3cret-pass" in it || "reader" in it })
    }

    @Test
    fun `a domain that redirects elsewhere never gets the password`() {
        repeat(3) { typed.enqueue(redirect(302)) }
        assertRejectedWithoutPassword(login(typedUrl))
    }

    @Test
    fun `a web page never gets the password`() {
        repeat(3) { typed.enqueue(MockResponse().setBody("<html>Parked domain</html>")) }
        assertRejectedWithoutPassword(login(typedUrl))
    }

    @Test
    fun `another GraphQL server never gets the password`() {
        repeat(3) { typed.enqueue(json("""{"data":{"aboutServer":{"name":"Other","version":"1"}}}""")) }
        assertRejectedWithoutPassword(login(typedUrl))
    }

    @Test
    fun `an answer without the expected fields never gets the password`() {
        repeat(3) { typed.enqueue(json("""{"data":{}}""")) }
        assertRejectedWithoutPassword(login(typedUrl))
    }

    @Test
    fun `a server that is restarting is not reported as a wrong address`() {
        repeat(3) { typed.enqueue(MockResponse().setResponseCode(502)) }
        val message = login(typedUrl).exceptionOrNull()?.message.orEmpty()
        assertTrue(message, message.contains("no está disponible"))
        assertFalse(bodiesSent().any { "s3cret-pass" in it })
    }

    @Test
    fun `a redirected login is not followed`() {
        typed.enqueue(json("""{"data":{"aboutServer":{"name":"Suwayomi-Server","version":"v2"}}}"""))
        typed.enqueue(redirect(307))
        assertTrue(login(typedUrl).exceptionOrNull() is GraphQlException)
        assertEquals(2, bodiesSent().size)
    }

    @Test
    fun `redirects never carry the session`() {
        container.prefs.serverUrl = typedUrl
        container.prefs.setTokens("old-access", "refresh-token", "reader")
        repeat(4) { typed.enqueue(redirect(307)) }
        assertNull(runBlocking { container.httpClient.refreshAccessToken() })
        assertTrue(runBlocking { runCatching { container.suwayomiApi.accountSettings() } }.isFailure)
        assertTrue(bodiesSent().isNotEmpty())
        // A failed refresh for a network reason must not sign the user out.
        assertEquals("refresh-token", container.prefs.refreshToken)
    }

    @Test
    fun `the user's server signs in`() {
        val suwayomi = FakeSuwayomi().apply { start() }
        try {
            assertEquals("access", login(suwayomi.url).getOrThrow().accessToken)
            assertEquals(listOf("AboutServer", "Login"), suwayomi.operations.toList())
        } finally {
            suwayomi.stop()
        }
    }
}
