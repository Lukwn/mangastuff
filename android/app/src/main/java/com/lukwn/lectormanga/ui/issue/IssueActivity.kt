package com.lukwn.lectormanga.ui.issue

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import androidx.activity.OnBackPressedCallback
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.data.library.Issue
import com.lukwn.lectormanga.data.library.IssueSeries
import com.lukwn.lectormanga.data.library.entryOf
import com.lukwn.lectormanga.data.library.lastSunday
import com.lukwn.lectormanga.data.library.seriesLeft
import com.lukwn.lectormanga.databinding.ActivityIssueBinding
import com.lukwn.lectormanga.databinding.ItemIssueRowBinding
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.common.isLight
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import com.lukwn.lectormanga.ui.widget.ArtView
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** «El número de la semana»: front page and contents, the title page of each series and the last page. */
class IssueActivity : FragmentActivity() {

    private lateinit var binding: ActivityIssueBinding
    private lateinit var model: IssueModel
    private val container get() = (application as LectorMangaApp).container

    /** [CONTENTS], [CLOSING] or the manga whose title page is shown. */
    var step = CONTENTS
        private set
    private var reading = false
    private var toneJob: Job? = null
    /** The chapter whose page list the title page has asked for. */
    private var warmed = 0
    private var shownTitle: String? = null
    private var shownCovers: List<String?>? = null

    private val issue: Issue? get() = model.state.value.current?.issue

    private val backToContents = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = show(CONTENTS)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityIssueBinding.inflate(layoutInflater)
        setContentView(binding.root)
        WindowInsetsHelper.applyEdgeToEdge(this, binding.root, topView = binding.root, bottomView = binding.root)
        step = savedInstanceState?.getInt(STATE_STEP) ?: intent.getIntExtra(EXTRA_STEP, CONTENTS)
        onBackPressedDispatcher.addCallback(this, backToContents)

        model = ViewModelProvider(this)[IssueModel::class.java]
        model.start(container)

        binding.btnIssueBack.setOnClickListener { finish() }
        binding.btnStatusBack.setOnClickListener { finish() }
        binding.btnStatusRetry.setOnClickListener { model.load(container) }
        binding.btnClose.setOnClickListener { finish() }
        binding.btnSkipped.setOnClickListener { show(CONTENTS) }
        binding.titlePage.root.setOnClickListener { read() }
        binding.contents.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> sizeFront() }

        render()
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.CREATED) { model.state.collect { render() } }
        }
    }

    override fun onStart() {
        super.onStart()
        // Back from the reader: what was read counts.
        model.load(container)
        render()
    }

    override fun onStop() {
        super.onStop()
        // Back from the reader lands on the contents.
        if (reading) show(CONTENTS)
        reading = false
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        reading = false
        show(intent.getIntExtra(EXTRA_STEP, CONTENTS))
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putInt(STATE_STEP, step)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_ESCAPE) {
            if (event.action == KeyEvent.ACTION_UP) onBackPressedDispatcher.onBackPressed()
            return true
        }
        if (step > 0 && event.keyCode in READ_KEYS) {
            if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) read()
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    private fun show(next: Int) {
        step = next
        render()
    }

    private fun titled(): IssueSeries? = issue?.series?.firstOrNull { it.manga.id == step }

    private fun read() {
        val series = titled() ?: return
        if (reading) return
        reading = true
        startActivity(
            ReaderActivity.createIntent(this, series.manga.id, series.manga.title, entryOf(series).id, issue = true),
        )
    }

    private fun render() {
        val state = model.state.value
        val issue = issue
        // A series that is no longer in the issue.
        if (issue != null && step > 0 && titled() == null) step = CONTENTS
        backToContents.isEnabled = issue != null && step != CONTENTS

        binding.loading.visibility = if (issue == null && !state.loaded) View.VISIBLE else View.GONE
        binding.status.visibility = if (issue == null && state.loaded) View.VISIBLE else View.GONE
        binding.statusTitle.setText(if (state.error == null) R.string.issue_none else R.string.issue_failed)
        binding.statusDetail.text = state.error ?: getString(R.string.issue_none_detail)
        binding.btnStatusRetry.visibility = if (state.error == null) View.GONE else View.VISIBLE

        binding.contents.visibility = if (issue != null && step == CONTENTS) View.VISIBLE else View.GONE
        binding.titlePage.root.visibility = if (issue != null && step > 0) View.VISIBLE else View.GONE
        binding.closing.visibility = if (issue != null && step == CLOSING) View.VISIBLE else View.GONE
        binding.edge.visibility = if (issue != null) View.VISIBLE else View.GONE
        if (issue == null) return

        binding.edge.show(issue.edge(container.suwayomiApi::resolveUrl), lifecycleScope)
        when {
            step == CONTENTS -> renderContents(issue)
            step == CLOSING -> renderClosing(issue)
            else -> titled()?.let(::renderTitle)
        }
    }

    private fun renderContents(issue: Issue) {
        binding.front.show(issue.front(this, container.suwayomiApi::resolveUrl))
        binding.rows.removeAllViews()
        for (series in issue.series) {
            val row = ItemIssueRowBinding.inflate(LayoutInflater.from(this), binding.rows, true)
            val read = series.chapters.all { it.isRead }
            row.number.text = numbers(series)
            row.title.text = series.manga.title
            val detail = if (read) getString(R.string.issue_read) else pagesOf(series.chapters)?.let { pagesLabel(this, it) }
            row.detail.text = detail.orEmpty()
            row.detail.visibility = if (detail == null) View.GONE else View.VISIBLE
            row.root.alpha = if (read) DIMMED else 1f
            row.root.setOnClickListener { show(series.manga.id) }
        }
        val left = seriesLeft(issue)
        val anyRead = issue.series.any { item -> item.chapters.any { it.isRead } }
        binding.btnStart.setText(
            when {
                left.isEmpty() -> R.string.issue_again
                anyRead -> R.string.issue_continue
                else -> R.string.issue_start
            },
        )
        binding.btnStart.setOnClickListener { show((left.firstOrNull() ?: issue.series.first()).manga.id) }
    }

    /** The front page takes the whole screen; beside the contents, the shape of a magazine. */
    private fun sizeFront() {
        val box = binding.contents
        if (box.width == 0 || box.height == 0) return
        val frame = binding.frontBox
        val params = frame.layoutParams as LinearLayout.LayoutParams
        val beside = (box as? LinearLayout)?.orientation == LinearLayout.HORIZONTAL
        val width = if (beside) minOf((box.height * 3 / 4.05f).toInt(), box.width * 55 / 100) else params.width
        val height = if (beside) params.height else box.height
        if (params.width != width || params.height != height) {
            params.width = width
            params.height = height
            frame.post { frame.requestLayout() }
        }
        // Under the masthead.
        val arrow = binding.btnIssueBack.layoutParams as ViewGroup.MarginLayoutParams
        val top = (if (beside) width else box.width) / 4
        if (arrow.topMargin != top) {
            arrow.topMargin = top
            binding.btnIssueBack.post { binding.btnIssueBack.requestLayout() }
        }
    }

    private fun renderTitle(series: IssueSeries) {
        warmUp(entryOf(series).id)
        val page = binding.titlePage
        val art = container.suwayomiApi.resolveUrl(series.manga.cover)
        page.number.text = entryNumber(series)
        page.name.text = series.manga.title
        val detail = seriesDetail(this, series)
        page.detail.text = detail
        page.detail.visibility = if (detail.isEmpty()) View.INVISIBLE else View.VISIBLE
        page.root.contentDescription = getString(R.string.issue_title_description, series.manga.title)
        if (shownTitle == art && art != null) return
        shownTitle = art
        page.art.maxScreenShare = 1f
        page.art.show(art)
        fun paint(tone: Int) {
            val color = getColor(if (isLight(tone)) R.color.bg_app else R.color.text_primary)
            page.root.setBackgroundColor(tone)
            page.number.setTextColor(color)
            page.detail.setTextColor(color)
        }
        paint(IssueTones.known(art) ?: getColor(R.color.bg_elevated))
        toneJob?.cancel()
        toneJob = lifecycleScope.launch { paint(IssueTones.of(this@IssueActivity, art)) }
    }

    /** So that the source has the pages at hand when the reader asks; it opens anyway if it fails. */
    private fun warmUp(chapterId: Int) {
        if (warmed == chapterId) return
        warmed = chapterId
        lifecycleScope.launch { runCatching { container.suwayomiApi.fetchChapterPages(chapterId) } }
    }

    private fun renderClosing(issue: Issue) {
        val chapters = issue.series.flatMap { it.chapters }
        val count = resources.getQuantityString(R.plurals.issue_chapters, chapters.size, chapters.size)
        val pages = pagesOf(chapters)
        val amount = if (pages == null) count else getString(R.string.issue_amount, count, pagesLabel(this, pages))
        val next = lastSunday(System.currentTimeMillis()).plusDays(7)
        binding.summary.text = getString(R.string.issue_next, amount, dayAndMonth(next))
        val left = seriesLeft(issue).size
        binding.btnSkipped.visibility = if (left == 0) View.GONE else View.VISIBLE
        if (left > 0) binding.btnSkipped.text = resources.getQuantityString(R.plurals.issue_skipped, left, left)

        val arts = issue.series.map { container.suwayomiApi.resolveUrl(it.manga.cover) }
        if (arts == shownCovers) return
        shownCovers = arts
        binding.covers.removeAllViews()
        // They take what the text leaves: all in one row, or in several of the same height.
        val inRow = resources.getInteger(R.integer.issue_columns) == 0
        val columns = if (inRow) arts.size else resources.getInteger(R.integer.issue_columns) + if (arts.size > 6) 1 else 0
        val gap = (2 * resources.displayMetrics.density).toInt()
        arts.chunked(columns).forEach { group ->
            val row = LinearLayout(this)
            group.forEach { art ->
                val view = ArtView(this).apply { maxScreenShare = 1f }
                row.addView(view, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f).apply { setMargins(0, 0, gap, gap) })
                view.show(art)
            }
            binding.covers.addView(row, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        }
    }

    companion object {
        const val CONTENTS = 0
        const val CLOSING = -1
        private const val DIMMED = 0.45f
        private const val STATE_STEP = "step"
        private const val EXTRA_STEP = "step"
        private val READ_KEYS = setOf(
            KeyEvent.KEYCODE_SPACE, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER,
            KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_A, KeyEvent.KEYCODE_D,
            KeyEvent.KEYCODE_PAGE_DOWN,
        )

        /** With a [step] it goes back to the one already open, over whatever is on top of it. */
        fun createIntent(context: Context, step: Int? = null): Intent =
            Intent(context, IssueActivity::class.java).apply {
                if (step != null) {
                    putExtra(EXTRA_STEP, step)
                    addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                }
            }
    }
}
