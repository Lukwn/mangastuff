package com.lukwn.lectormanga

import android.os.Looper
import android.view.View
import android.widget.EditText
import androidx.test.core.app.ApplicationProvider
import androidx.work.WorkManager
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.db.LocalChapterEntity
import com.lukwn.lectormanga.data.db.PendingProgressEntity
import com.lukwn.lectormanga.data.download.ProgressSyncWorker
import com.lukwn.lectormanga.ui.auth.LoginActivity
import java.util.Base64
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Passwords of both kinds of account, and what a sign-in keeps on the device. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = LectorMangaApp::class)
class AccountTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val container get() = app.container
    private val suwayomi = FakeSuwayomi()

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        container.prefs.serverUrl = suwayomi.url
        runBlocking {
            container.db.localLibraryDao().upsertChapter(
                LocalChapterEntity(
                    id = 7, mangaId = 1, name = "Uno", cbzUri = "content://none/7", cbzFileName = "7.cbz",
                    cbzSizeBytes = 1, lastPageRead = 3, isRead = true, isBookmarked = true,
                ),
            )
        }
    }

    @After
    fun tearDown() {
        container.db.closeOnceOpen()
        suwayomi.stop()
    }

    private fun token(claims: String) =
        "e30.${Base64.getUrlEncoder().withoutPadding().encodeToString(claims.toByteArray())}.sig"

    private fun signedIn(claims: String) {
        container.prefs.setTokens(token(claims), "refresh", "me")
        suwayomi.password = "current-pass"
    }

    private fun changePassword(current: String = "current-pass") = runBlocking {
        runCatching { container.suwayomiApi.changeOwnPassword("me", current, "brand-new-pass") }
    }

    @Test
    fun `the administrator changes it in the settings and does not sign in again`() {
        signedIn("""{"sub":"1","roles":["ADMIN"]}""")
        changePassword().getOrThrow()
        assertEquals(listOf("AboutServer", "Login", "ChangePassword"), suwayomi.operations.toList())
        assertEquals("brand-new-pass", suwayomi.password)
    }

    @Test
    fun `a server without accounts uses the settings, after checking the current one`() {
        signedIn("""{"exp":2000000000}""")
        assertTrue(changePassword(current = "wrong").isFailure)
        assertFalse("ChangePassword" in suwayomi.operations)
        changePassword().getOrThrow()
        assertTrue("ChangePassword" in suwayomi.operations)
    }

    @Test
    fun `another account sets its own and signs in with it`() {
        signedIn("""{"sub":"2","roles":["USER"]}""")
        suwayomi.accessToken = token("""{"sub":"2","roles":["USER"],"token_version":2}""")

        val wrong = changePassword(current = "wrong").exceptionOrNull()
        assertEquals("La contraseña actual no es correcta.", wrong?.message)

        suwayomi.operations.clear()
        changePassword().getOrThrow()
        assertEquals(listOf("SetPassword", "AboutServer", "Login"), suwayomi.operations.toList())
        assertEquals(suwayomi.accessToken, container.prefs.accessToken)
    }

    /** Signs in through the screen after the session of «me» ended with progress still unsent. */
    private fun signInAfterExpiry(username: String) {
        container.prefs.setTokens("old", "old-refresh", "me")
        container.prefs.clearAuth()
        container.prefs.newChaptersSince = 123L
        runBlocking { container.db.pendingProgressDao().upsert(PendingProgressEntity(7, 1, 3, true, 1L)) }

        val activity = Robolectric.buildActivity(LoginActivity::class.java).setup().get()
        activity.findViewById<EditText>(R.id.input_username).setText(username)
        activity.findViewById<EditText>(R.id.input_password).setText("some-password")
        activity.findViewById<View>(R.id.btn_login).performClick()
        val deadline = System.currentTimeMillis() + 10_000
        while (!activity.isFinishing && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        assertTrue(activity.isFinishing)
    }

    private fun pending() = runBlocking { container.db.pendingProgressDao().getAll() }

    private fun local() = runBlocking { container.db.localLibraryDao().getChapter(7) }

    @Test
    fun `signing in again with the same account keeps everything`() {
        signInAfterExpiry("Me")
        assertEquals(listOf(7), pending().map { it.chapterId })
        assertEquals(3, local()?.lastPageRead)
        assertEquals(true, local()?.isBookmarked)
        assertEquals(123L, container.prefs.newChaptersSince)
        // And it is on its way.
        val sync = WorkManager.getInstance(app).getWorkInfosForUniqueWork(ProgressSyncWorker.WORK_NAME).get()
        assertEquals(1, sync.size)
    }

    @Test
    fun `signing in with another account forgets what was read`() {
        signInAfterExpiry("sister")
        assertTrue(pending().isEmpty())
        assertNotNull(local())
        assertEquals(0, local()?.lastPageRead)
        assertEquals(false, local()?.isRead)
        assertEquals(false, local()?.isBookmarked)
        assertEquals(0L, container.prefs.newChaptersSince)
    }
}
