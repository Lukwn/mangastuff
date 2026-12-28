package com.lukwn.lectormanga

import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.clips.Area
import com.lukwn.lectormanga.data.clips.ClipDraft
import com.lukwn.lectormanga.data.clips.ClipRepository
import com.lukwn.lectormanga.data.clips.ClipsApi
import java.io.File
import java.util.Base64
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = LectorMangaApp::class)
class ClipRepositoryTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val container get() = app.container
    private val suwayomi = FakeSuwayomi()
    private var scheduled = 0

    /** Its scope is cancelled: nothing is sent unless a test asks for it. */
    private val clips by lazy { repository(CoroutineScope(Job().apply { cancel() })) }

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        suwayomi.start()
        container.prefs.serverUrl = suwayomi.url
    }

    @After
    fun tearDown() {
        container.db.closeOnceOpen()
        suwayomi.stop()
    }

    private fun repository(scope: CoroutineScope) = ClipRepository(
        folder.root,
        ClipsApi(container.prefs, container.httpClient),
        container.prefs,
        scope,
    ) { scheduled++ }

    /** Longer than one piece of base64, to check that the pieces join. */
    private val image = ByteArray(200_000) { it.toByte() }

    private fun draft(title: String = "Berserk") =
        ClipDraft(1, title, 7, "Uno", 2, 10, Area(0.1f, 0.2f, 0.5f, 0.25f), 640, 360, image)

    private fun save(title: String = "Berserk", to: ClipRepository = clips) = runBlocking {
        to.save(draft(title))
        // Two in the same millisecond would have no order.
        Thread.sleep(2)
    }

    private fun upload() = runBlocking { clips.uploadPending() }
    private fun cached() = runBlocking { clips.cached() }
    private fun onServer() = suwayomi.clips.values.filter { !it.deleted }

    private fun files() = File(folder.root, "clips/pending").list().orEmpty().toList()

    @Test
    fun `saving uploads by itself`() {
        val live = repository(CoroutineScope(Dispatchers.Default))
        save(to = live)
        val deadline = System.currentTimeMillis() + 10_000
        while ((onServer().isEmpty() || files().isNotEmpty()) && System.currentTimeMillis() < deadline) Thread.sleep(10)

        val clip = runBlocking { live.cached() }.single()
        assertNull(clip.pendingFile)
        assertEquals("/api/clips/${clip.id}/image", clip.imageUrl)
        assertArrayEquals(image, Base64.getDecoder().decode(onServer().single().image))
        assertEquals(emptyList<String>(), files())
    }

    @Test
    fun `without network it stays on the device and goes later, once`() {
        suwayomi.down = true
        save()
        assertTrue(upload())
        val pending = cached().single()
        assertArrayEquals(image, pending.pendingFile?.readBytes())

        suwayomi.down = false
        assertFalse(upload())
        assertEquals(listOf(pending.id), onServer().map { it.id })
        assertNull(cached().single().pendingFile)
    }

    @Test
    fun `a lost answer does not duplicate it`() {
        for (failure in listOf(FakeSuwayomi.ClipFailure.SAVE_THEN_500, FakeSuwayomi.ClipFailure.SAVE_THEN_DISCONNECT)) {
            suwayomi.clips.clear()
            runBlocking { clips.forgetAccount() }
            suwayomi.clipFailure = failure
            save()
            assertTrue(upload())
            assertNotNull(cached().single().pendingFile)

            suwayomi.clipFailure = null
            assertFalse(upload())
            assertEquals(1, onServer().size)
            assertNull(cached().single().pendingFile)
        }
    }

    @Test
    fun `the image is copied from the device while it waits, then from the server`() = runBlocking {
        suwayomi.down = true
        save()
        val pending = cached().single()
        val dest = File(folder.root, "copy")
        clips.copyImage(pending, dest)
        assertArrayEquals(image, dest.readBytes())
        assertEquals(0, suwayomi.clipRequests.count { it.endsWith("/image") })

        suwayomi.down = false
        upload()
        // Still shown as pending, but its file is gone.
        for (clip in listOf(cached().single(), pending)) {
            dest.delete()
            clips.copyImage(clip, dest)
            assertArrayEquals(image, dest.readBytes())
        }
        assertEquals(2, suwayomi.clipRequests.count { it == "GET /${pending.id}/image" })
    }

    @Test
    fun `offline mode sends nothing`() {
        container.prefs.offlineMode = true
        save()
        assertTrue(upload())
        assertEquals(1, runBlocking { clips.refresh() }.size)
        assertEquals(0, suwayomi.clipRequests.size)
    }

    @Test
    fun `a rejected one is kept and does not block the others`() {
        save("rejected")
        save("good")
        assertFalse(upload())
        assertEquals(listOf("good"), onServer().map { it.fields.getValue("mangaTitle").toString().trim('"') })
        assertEquals(listOf("good", "rejected"), cached().map { it.mangaTitle }.sortedBy { it })
        assertNotNull(cached().single { it.mangaTitle == "rejected" }.pendingFile)
    }

    @Test
    fun `removing and undoing one that is waiting`() = runBlocking {
        suwayomi.down = true
        save()
        val clip = cached().single()
        clips.remove(clip)
        assertTrue(cached().isEmpty())
        assertFalse(upload())
        clips.restore(clip)
        assertEquals(listOf(clip.id), cached().map { it.id })

        suwayomi.down = false
        assertFalse(upload())
        assertEquals(1, onServer().size)
    }

    @Test
    fun `removing and undoing one that is on the server`() = runBlocking {
        save()
        val pending = cached().single()
        upload()
        // Also from a screen that still holds it as waiting.
        clips.remove(pending)
        assertTrue(onServer().isEmpty())
        assertTrue(cached().isEmpty())

        clips.restore(pending)
        assertEquals(1, onServer().size)
        assertEquals(listOf(pending.id), cached().map { it.id })
    }

    @Test
    fun `removing one whose answer was lost also removes it from the server`() = runBlocking {
        suwayomi.clipFailure = FakeSuwayomi.ClipFailure.SAVE_THEN_500
        save()
        upload()
        suwayomi.clipFailure = null
        clips.remove(cached().single())
        assertTrue(clips.refresh().isEmpty())
        assertTrue(onServer().isEmpty())
    }

    @Test
    fun `resuming cleans up what cannot be undone any more`() = runBlocking {
        suwayomi.down = true
        save()
        clips.remove(cached().single())
        File(folder.root, "clips/pending/orphan.img").writeText("x")
        clips.resume()
        assertEquals(emptyList<String>(), files())
    }

    @Test
    fun `the last list is seen without connection`() = runBlocking {
        save()
        upload()
        val listed = clips.refresh()
        suwayomi.down = true
        assertEquals(listed, repository(CoroutineScope(Job())).cached())
        assertTrue(runCatching { clips.refresh() }.isFailure)
        assertEquals(listed, cached())
    }

    @Test
    fun `another account finds nothing and nothing is sent`() = runBlocking {
        container.prefs.setTokens("old", "refresh", "me")
        container.prefs.offlineMode = true
        container.clips.save(draft())
        assertEquals(1, container.clips.cached().size)

        container.forgetPreviousAccount("sister")
        container.prefs.offlineMode = false
        assertFalse(container.clips.uploadPending())
        assertTrue(container.clips.cached().isEmpty())
        assertTrue(suwayomi.clips.isEmpty())
    }
}
