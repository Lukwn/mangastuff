package com.lukwn.lectormanga

import android.app.Activity
import android.app.ActivityManager
import android.content.ComponentName
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.os.Looper
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import androidx.fragment.app.FragmentActivity
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import com.lukwn.lectormanga.data.discover.Recommender
import com.lukwn.lectormanga.ui.RootActivity
import com.lukwn.lectormanga.ui.auth.LoginActivity
import com.lukwn.lectormanga.ui.common.Accent
import com.lukwn.lectormanga.ui.common.Dialogs
import com.lukwn.lectormanga.ui.common.LauncherIcon
import com.lukwn.lectormanga.ui.common.obi
import com.lukwn.lectormanga.ui.home.HomeAdapter
import com.lukwn.lectormanga.ui.home.HomeRow
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import com.lukwn.lectormanga.ui.reader.ReaderSettingsSheet
import com.lukwn.lectormanga.ui.settings.SettingsFragment
import com.lukwn.lectormanga.ui.widget.AccentBar
import kotlinx.coroutines.job
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAppTask

/** The accent colour that can be chosen, on screen and in the launcher. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = LectorMangaApp::class)
class AccentTest {
    private val app: LectorMangaApp get() = ApplicationProvider.getApplicationContext()
    private val container get() = app.container
    private val suwayomi = FakeSuwayomi()

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        joinAppWork()
        suwayomi.start()
        container.prefs.serverUrl = suwayomi.url
        container.prefs.setTokens("access", "refresh", "me")
        // Neither asks GitHub for updates.
        container.prefs.lastUpdateCheckMs = System.currentTimeMillis()
    }

    @After
    fun tearDown() {
        joinAppWork()
        container.db.closeOnceOpen()
        suwayomi.stop()
    }

    private fun joinAppWork() = runBlocking {
        withTimeout(10_000) { container.appScope.coroutineContext.job.children.forEach { it.join() } }
    }

    private fun color(accent: Accent) = app.getColor(accent.colorRes)

    private fun screen(): FragmentActivity = Robolectric.buildActivity(FragmentActivity::class.java)
        .also { it.get().setTheme(R.style.Theme_LectorManga) }
        .setup().get()

    private fun idle() = shadowOf(Looper.getMainLooper()).idle()

    private fun waitFor(done: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 10_000
        while (!done() && System.currentTimeMillis() < deadline) {
            idle()
            Thread.sleep(10)
        }
        assertTrue(done())
    }

    @Test
    @Config(sdk = [26, 34])
    fun everyAccentReachesTheActivityItsSheetsAndItsDialogs() {
        for (accent in Accent.entries) {
            container.prefs.accent = accent
            val activity = screen()
            assertEquals(accent.id, color(accent), activity.obi())

            val sheet = ReaderSettingsSheet.newInstance(1)
            sheet.show(activity.supportFragmentManager, null)
            idle()
            assertEquals(accent.id, color(accent), sheet.requireContext().obi())
            assertEquals(accent.id, color(accent), sheet.requireView().context.obi())

            val dialog = Dialogs.builder(activity).setMessage("-").show()
            assertEquals(accent.id, color(accent), dialog.context.obi())
            dialog.dismiss()
        }
    }

    @Test
    fun anUnknownAccentIsYellow() {
        assertEquals(Accent.YELLOW, Accent.fromId(null))
        assertEquals(Accent.YELLOW, Accent.fromId("gold"))
        assertEquals(Color.parseColor("#FFD21F"), color(Accent.YELLOW))
    }

    @Test
    @Config(sdk = [26, 34], qualifiers = "h2000dp")
    fun theScreensWithTheAccentOpenWithAnotherOne() {
        container.prefs.accent = Accent.RED

        val activity = screen()
        val adapter = HomeAdapter(onOpen = { _, _ -> }, onAction = {})
        val list = RecyclerView(activity).apply {
            layoutManager = LinearLayoutManager(activity)
            this.adapter = adapter
        }
        activity.setContentView(list)
        adapter.submitList(listOf(HomeRow.NewsHeader("Un capítulo esta semana.")))
        waitFor { list.childCount == 1 }
        assertEquals(color(Accent.RED), (list.getChildAt(0).background as ColorDrawable).color)

        // The drawables that take the colour from the theme.
        for (id in listOf(R.drawable.bg_news, R.drawable.bg_next, R.drawable.bg_progress, R.drawable.bg_button_text,
            R.drawable.bg_button_primary, R.drawable.ic_logo)) {
            assertNotNull(activity.getDrawable(id))
        }

        val settings = SettingsFragment()
        screen().supportFragmentManager.beginTransaction().add(android.R.id.content, settings).commitNow()
        idle()
        assertEquals(Accent.RED, settings.requireView().findViewById<AccentBar>(R.id.accent_bar).selected)

        suwayomi.mangas[1] = "Vagabond"
        // So that nothing is asked to AniList.
        suwayomi.mangaMetas[1] = mapOf(
            Recommender.ANILIST_ID_META to Recommender.encodeAniListId(null, System.currentTimeMillis() / 1000L),
        )
        suwayomi.chapters[1] = FakeSuwayomi.FakeChapter(1, 1, "Cap. 1")
        val manga = Robolectric
            .buildActivity(MangaDetailActivity::class.java, MangaDetailActivity.createIntent(app, 1, "Vagabond"))
            .setup().get()
        assertEquals(color(Accent.RED), manga.obi())
        val chapters = manga.findViewById<RecyclerView>(R.id.rv_chapters)
        waitFor { chapters.findViewById<View>(R.id.chapter_name) != null }

        suwayomi.down = true
        val login = Robolectric.buildActivity(LoginActivity::class.java).setup().get()
        assertEquals(color(Accent.RED), login.obi())
    }

    @Test
    fun everyAliasIsInTheManifestAndOpensTheSameActivity() {
        for (accent in Accent.entries) {
            val info = app.packageManager.getActivityInfo(
                LauncherIcon.component(app, accent),
                PackageManager.MATCH_DISABLED_COMPONENTS,
            )
            assertEquals(RootActivity::class.java.name, info.targetActivity)
            assertEquals(accent.id, accent == Accent.YELLOW, info.enabled)
        }
        // The name the launcher already has on the home screen.
        assertEquals(
            ComponentName(app.packageName, "com.lukwn.lectormanga.ui.MainActivity"),
            LauncherIcon.component(app, Accent.YELLOW),
        )
    }

    private fun enabled() = Accent.entries.filter { LauncherIcon.isEnabled(app, it) }

    @Test
    fun onlyTheAliasOfTheAccentStaysEnabled() {
        assertEquals(listOf(Accent.YELLOW), enabled())
        for (accent in listOf(Accent.RED, Accent.GREEN, Accent.YELLOW, Accent.YELLOW)) {
            LauncherIcon.sync(app, accent)
            assertEquals(listOf(accent), enabled())
        }
    }

    /** Disabling the entry the app was opened from closes it: the folder would never be chosen. */
    @Test
    fun theLauncherWaitsWhileTheFolderPickerIsOpen() {
        val task = ShadowAppTask.newInstance()
        shadowOf(app.getSystemService(ActivityManager::class.java)).setAppTasks(listOf(task))
        fun top(packageName: String) = shadowOf(task).setTaskInfo(
            ActivityManager.RecentTaskInfo().apply { topActivity = ComponentName(packageName, "Screen") },
        )
        container.prefs.accent = Accent.RED
        val controller = Robolectric.buildActivity(FragmentActivity::class.java).setup()

        top("com.android.documentsui")
        controller.pause().stop()
        joinAppWork()
        assertEquals(listOf(Accent.YELLOW), enabled())

        top(app.packageName)
        controller.restart().resume().pause().stop()
        joinAppWork()
        assertEquals(listOf(Accent.RED), enabled())
    }

    @Test
    fun theLauncherChangesOnlyOnceTheAppIsLeft() {
        // Without saved fragments: Home would ask AniList for its shelves.
        val controller = Robolectric.buildActivity(RootActivity::class.java)
            .create(Bundle().apply { putInt("active_tab", R.id.nav_library) })
            .start().resume().visible()
        fun current(): Activity = controller.get()
        fun settings() = (current() as FragmentActivity).supportFragmentManager.fragments
            .filterIsInstance<SettingsFragment>()
        current().findViewById<View>(R.id.nav_settings).performClick()
        waitFor { settings().singleOrNull()?.view != null }
        val before = current()

        val bar = current().findViewById<LinearLayout>(R.id.accent_bar)
        val blue = bar.getChildAt(Accent.BLUE.ordinal) as ImageView
        blue.performClick()
        waitFor { current() !== before && settings().singleOrNull()?.view != null }

        assertEquals(Accent.BLUE, container.prefs.accent)
        assertEquals(color(Accent.BLUE), current().obi())
        assertTrue(current().findViewById<FrameLayout>(R.id.fragment_container).childCount == 1)
        assertEquals(Accent.BLUE, current().findViewById<AccentBar>(R.id.accent_bar).selected)
        joinAppWork()
        assertEquals(listOf(Accent.YELLOW), enabled())

        controller.pause().stop()
        joinAppWork()
        assertEquals(listOf(Accent.BLUE), enabled())
    }
}
