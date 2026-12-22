package com.lukwn.lectormanga

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Looper
import android.widget.TextView
import androidx.fragment.app.FragmentActivity
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.work.ListenableWorker
import androidx.work.NetworkType
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.testing.TestListenableWorkerBuilder
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.db.DownloadTaskEntity
import com.lukwn.lectormanga.data.download.ChapterDownloadWorker
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.ui.downloads.DownloadsFragment
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.job
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowNetworkCapabilities

/** Downloads to this device and the connection. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = LectorMangaApp::class)
class DownloadNetworkTest {
    @get:Rule
    val temp = TemporaryFolder()

    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val container get() = app.container
    private val tasks get() = container.db.downloadDao()
    private val connectivity get() = app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        // On starting, the app resumes the queue: on a slow machine it would find the one of the test.
        runBlocking { withTimeout(10_000) { container.appScope.coroutineContext.job.children.forEach { it.join() } } }
    }

    @After
    fun tearDown() {
        container.db.closeOnceOpen()
    }

    private fun queue() = runBlocking {
        container.downloadManager.enqueueChapters(1, "Vagabond", null, listOf(Chapter(id = 1, mangaId = 1, name = "Uno")))
    }

    private fun work() = WorkManager.getInstance(app).getWorkInfosForUniqueWork(ChapterDownloadWorker.WORK_NAME).get()

    private fun pending() = work().single { !it.state.isFinished }

    @Test
    fun countsOnlyTheChaptersItAdds() {
        assertEquals(1, queue())
        assertEquals(0, queue())
    }

    @Test
    fun onlyOverWifiByDefault() {
        queue()
        assertEquals(NetworkType.UNMETERED, pending().constraints.requiredNetworkType)
    }

    @Test
    fun anyNetworkWhenAllowed() {
        container.prefs.downloadWifiOnly = false
        queue()
        assertEquals(NetworkType.CONNECTED, pending().constraints.requiredNetworkType)
    }

    @Test
    fun changingTheSettingReplacesTheWaitingWork() {
        queue()
        val waiting = pending()
        assertEquals(WorkInfo.State.ENQUEUED, waiting.state)

        container.prefs.downloadWifiOnly = false
        runBlocking { container.downloadManager.networkSettingChanged() }
        val replaced = pending()
        assertTrue(replaced.id != waiting.id)
        assertEquals(NetworkType.CONNECTED, replaced.constraints.requiredNetworkType)
    }

    private fun failingDownload(): ListenableWorker.Result = runBlocking {
        // No server and no folder: whatever it tries fails.
        tasks.upsert(
            DownloadTaskEntity(
                chapterId = 1, mangaId = 1, mangaTitle = "Vagabond", chapterName = "Uno",
                status = DownloadTaskEntity.STATUS_QUEUED,
            ),
        )
        withContext(Dispatchers.IO) { TestListenableWorkerBuilder<ChapterDownloadWorker>(app).build().doWork() }
    }

    @Test
    fun aFailureWithoutTheWantedNetworkWaitsForIt() = runBlocking {
        shadowOf(connectivity).setActiveNetworkInfo(null)
        assertEquals(ListenableWorker.Result.retry(), failingDownload())
        assertEquals(DownloadTaskEntity.STATUS_QUEUED, tasks.getTask(1)!!.status)
    }

    @Test
    fun aFailureWithNetworkMarksTheChapter() = runBlocking {
        container.prefs.downloadWifiOnly = false
        assertEquals(ListenableWorker.Result.success(), failingDownload())
        assertEquals(DownloadTaskEntity.STATUS_FAILED, tasks.getTask(1)!!.status)
    }

    @Test
    fun downloadsSayTheyWaitForWifi() {
        queue()
        val activity = Robolectric.buildActivity(FragmentActivity::class.java)
            .also { it.get().setTheme(R.style.Theme_LectorManga) }
            .setup().get()
        val fragment = DownloadsFragment()
        activity.supportFragmentManager.beginTransaction().add(android.R.id.content, fragment).commitNow()
        val list = fragment.requireView() as RecyclerView
        fun subtitle() = (0 until list.childCount)
            .firstNotNullOfOrNull { list.getChildAt(it).findViewById<TextView>(R.id.subtitle) }?.text?.toString()

        // The default network of the tests is a mobile one.
        waitFor { subtitle() == "Esperando Wi-Fi" }

        val wifi = ShadowNetworkCapabilities.newInstance()
        shadowOf(wifi).addCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
        shadowOf(connectivity).networkCallbacks.forEach {
            it.onCapabilitiesChanged(connectivity.activeNetwork!!, wifi)
        }
        waitFor { subtitle() == "En cola" }
    }

    private fun waitFor(done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 10_000
        while (!done() && System.currentTimeMillis() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        assertTrue(done())
    }
}
