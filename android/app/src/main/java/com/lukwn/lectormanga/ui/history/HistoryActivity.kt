package com.lukwn.lectormanga.ui.history

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.ConcatAdapter
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.covers.cover
import com.lukwn.lectormanga.data.network.ChapterManga
import com.lukwn.lectormanga.data.network.ChapterWithManga
import com.lukwn.lectormanga.databinding.ActivityHistoryBinding
import com.lukwn.lectormanga.databinding.ItemHistoryMonthBinding
import com.lukwn.lectormanga.databinding.ItemHistoryRowBinding
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.common.kept
import com.lukwn.lectormanga.ui.common.loadCover
import com.lukwn.lectormanga.ui.common.readable
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import com.lukwn.lectormanga.ui.widget.ViewAdapter
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** What was read and when, on any device. */
class HistoryActivity : FragmentActivity() {

    private lateinit var binding: ActivityHistoryBinding
    private val container get() = (application as LectorMangaApp).container
    private val model by lazy { ViewModelProvider(this)[HistoryModel::class.java] }
    private val chapters get() = model.chapters
    private var hasMore by kept(::model, HistoryModel::hasMore)
    private var loading: Job? = null
    private lateinit var adapter: HistoryAdapter
    private lateinit var monthHeader: ItemHistoryMonthBinding
    /** The month the user has gone to; null until then. */
    private var chosenMonth by kept(::model, HistoryModel::chosenMonth)
    private var shownMonth by kept(::model, HistoryModel::shownMonth)
    private var loadingMonth: Job? = null
    private var selectedManga: ChapterManga? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityHistoryBinding.inflate(layoutInflater)
        setContentView(binding.root)
        WindowInsetsHelper.applyEdgeToEdge(activity = this, root = binding.root, topView = binding.topBar)

        binding.btnBack.setOnClickListener { finish() }
        binding.status.setOnClickListener { load(reset = true) }
        adapter = HistoryAdapter(
            resolveUrl = container.suwayomiApi::resolveUrl,
            onOpenChapter = { startActivity(ReaderActivity.createIntent(this, it.manga.id, it.manga.title, it.id)) },
            onOpenManga = ::openManga,
        )
        val layout = LinearLayoutManager(this)
        binding.rvHistory.layoutManager = layout
        setUpMonth()
        val rows = ConcatAdapter(ViewAdapter(monthHeader.root), adapter)
        binding.rvHistory.adapter = rows
        binding.rvHistory.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrolled(recyclerView: RecyclerView, dx: Int, dy: Int) {
                if (dy > 0 && layout.findLastVisibleItemPosition() >= rows.itemCount - 8) load(reset = false)
            }
        })
        showRetained()
    }

    /** After a rotation: what was there at once, so the list finds its place, keeping the pages loaded. */
    private fun showRetained() {
        if (chapters.isNotEmpty()) adapter.submit(HistoryRows.build(chapters, ZoneId.systemDefault()))
        val month = shownMonth
        val page = model.monthPage
        if (month != null && page != null) showMonth(month, page, LocalDate.now())
        // Stale: the screen was left and, turned meanwhile, is created again instead of restarted.
        if (chapters.isEmpty() || model.stale) load(reset = true)
        if (page == null || model.stale || (chosenMonth != null && chosenMonth != month)) loadMonth()
    }

    override fun onStop() {
        super.onStop()
        if (!isChangingConfigurations) model.stale = true
    }

    override fun onRestart() {
        super.onRestart()
        // Back from the reader: what was just read goes first.
        load(reset = true)
        loadMonth()
    }

    private fun openManga(manga: ChapterManga) {
        val cover = container.suwayomiApi.resolveUrl(manga.cover)
        startActivity(MangaDetailActivity.createIntent(this, manga.id, manga.title, cover))
    }

    private fun setUpMonth() {
        monthHeader = ItemHistoryMonthBinding.inflate(layoutInflater, binding.rvHistory, false)
        monthHeader.btnPreviousMonth.setOnClickListener { goToMonth(-1) }
        monthHeader.btnNextMonth.setOnClickListener { goToMonth(1) }
        monthHeader.monthManga.setOnClickListener { selectedManga?.let(::openManga) }
        monthHeader.monthView.onDaySelected = { day, manga, read ->
            selectedManga = manga
            monthHeader.monthManga.text = manga.title
            monthHeader.monthDay.text = dayText(shownMonth?.atDay(day), read)
        }
    }

    /** What was read in a day, told from the panel's manga. */
    private fun dayText(date: LocalDate?, read: DayCount): String {
        val own = resources.getQuantityString(R.plurals.month_day, read.chapters, date?.let(::dayName), read.chapters)
        val first = read.others.firstOrNull() ?: return own
        val rest = read.others.sumOf { it.chapters }
        return if (read.others.size == 1) {
            getString(R.string.month_day_and_manga, own, rest, first.manga.title)
        } else {
            getString(R.string.month_day_and_mangas, own, rest, read.others.size)
        }
    }

    private fun dayName(date: LocalDate): String = DAY_NAME.format(date)

    private fun goToMonth(by: Long) {
        val from = chosenMonth ?: shownMonth ?: return
        val target = from.plusMonths(by)
        if (target > YearMonth.now()) return
        chosenMonth = target
        loadMonth()
    }

    /** The month on top of the list; the list works the same without it. */
    private fun loadMonth() {
        loadingMonth?.cancel()
        loadingMonth = lifecycleScope.launch {
            val zone = ZoneId.systemDefault()
            val today = LocalDate.now(zone)
            suspend fun read(month: YearMonth): List<ChapterWithManga> {
                val (from, to) = monthRange(month, zone)
                return container.suwayomiApi.readingsBetween(from, to)
            }
            try {
                var month = chosenMonth ?: YearMonth.from(today)
                var readings = read(month)
                // In the first days of a month, the last one is still the interesting one.
                if (chosenMonth == null && readings.isEmpty()) {
                    month = month.minusMonths(1)
                    readings = read(month)
                    if (readings.isEmpty()) {
                        monthHeader.monthContent.visibility = View.GONE
                        return@launch
                    }
                }
                val page = readingMonth(readings, month, today, zone)
                model.monthPage = page
                showMonth(month, page, today)
            } catch (e: java.util.concurrent.CancellationException) {
                throw e
            } catch (e: Exception) {
                // What is on screen stays, and the arrows go on from there.
                if (chosenMonth != null) chosenMonth = shownMonth
            }
        }
    }

    private fun showMonth(month: YearMonth, page: ReadingMonth, today: LocalDate) {
        // Before the first layout the place is still to be restored.
        val atTop = binding.rvHistory.isLaidOut && !binding.rvHistory.canScrollVertically(-1)
        shownMonth = month
        val header = monthHeader
        val name = MONTH_NAME.format(month).replaceFirstChar { it.titlecase(SPANISH) }
        header.monthTitle.text = if (month.year == today.year) name else "$name ${month.year}"
        val isLast = month >= YearMonth.from(today)
        header.btnNextMonth.isEnabled = !isLast
        header.btnNextMonth.alpha = if (isLast) 0.35f else 1f

        val hasReadings = page.chapters > 0
        header.monthTotal.visibility = if (hasReadings) View.VISIBLE else View.GONE
        header.monthSelection.visibility = if (hasReadings) View.VISIBLE else View.GONE
        header.monthCount.text = page.chapters.toString()
        val chapters = resources.getQuantityString(R.plurals.month_chapters, page.chapters)
        val days = resources.getQuantityString(R.plurals.month_days, page.days, page.days)
        val top = page.top?.takeIf { it.chapters < page.chapters }
        header.monthSummary.text = if (top == null) {
            getString(R.string.month_total, chapters, days)
        } else {
            getString(R.string.month_total_top, chapters, days, top.chapters, top.manga.title)
        }
        header.monthView.show(
            page,
            coverUrl = container.suwayomiApi::resolveUrl,
            dayName = { dayName(month.atDay(it)) },
        )
        header.monthContent.visibility = View.VISIBLE
        // The list keeps in place what was on screen, so a header that appears would not be seen.
        if (atTop) binding.rvHistory.scrollToPosition(0)
    }

    private fun load(reset: Boolean) {
        if (reset) loading?.cancel() else if (!hasMore || loading?.isActive == true) return
        loading = lifecycleScope.launch {
            if (chapters.isEmpty()) showStatus(getString(R.string.history_loading))
            val offset = if (reset) 0 else chapters.size
            // Starting over asks for as much as there was, so the place is not lost.
            val size = if (reset) chapters.size.coerceIn(PAGE_SIZE, MAX_RELOAD) else PAGE_SIZE
            try {
                val page = container.suwayomiApi.history(offset, size)
                if (reset) {
                    chapters.clear()
                    model.stale = false
                }
                hasMore = page.size == size
                // Reading elsewhere shifts the pages: the same chapter can come twice.
                val known = chapters.mapTo(HashSet()) { it.id }
                chapters += page.filter { it.id !in known }
                adapter.submit(HistoryRows.build(chapters, ZoneId.systemDefault()))
                showStatus(if (chapters.isEmpty()) getString(R.string.history_empty) else null)
            } catch (e: java.util.concurrent.CancellationException) {
                throw e
            } catch (e: Exception) {
                if (chapters.isEmpty()) showStatus(getString(R.string.history_failed, e.readable()))
            }
        }
    }

    private fun showStatus(text: String?) {
        binding.status.text = text
        binding.status.visibility = if (text == null) View.GONE else View.VISIBLE
    }

    private class HistoryAdapter(
        private val resolveUrl: (String?) -> String?,
        private val onOpenChapter: (ChapterWithManga) -> Unit,
        private val onOpenManga: (ChapterManga) -> Unit,
    ) : RecyclerView.Adapter<RecyclerView.ViewHolder>() {
        private var rows: List<HistoryRow> = emptyList()
        private val locale = Locale("es", "ES")
        private val dayFormat = DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG).withLocale(locale)
        private val timeFormat = DateTimeFormatter.ofPattern("HH:mm", locale)

        fun submit(newRows: List<HistoryRow>) {
            rows = newRows
            notifyDataSetChanged()
        }

        override fun getItemCount(): Int = rows.size

        override fun getItemViewType(position: Int): Int =
            if (rows[position] is HistoryRow.Day) R.layout.item_history_day else R.layout.item_history_row

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
            val inflater = LayoutInflater.from(parent.context)
            return if (viewType == R.layout.item_history_day) {
                DayVH(inflater.inflate(viewType, parent, false) as TextView)
            } else {
                ReadingVH(ItemHistoryRowBinding.inflate(inflater, parent, false))
            }
        }

        override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
            when (val row = rows[position]) {
                is HistoryRow.Day -> (holder as DayVH).bind(row.date)
                is HistoryRow.Reading -> (holder as ReadingVH).bind(row)
            }
        }

        private inner class DayVH(private val view: TextView) : RecyclerView.ViewHolder(view) {
            fun bind(date: LocalDate) {
                val today = LocalDate.now()
                view.text = when (date) {
                    today -> view.context.getString(R.string.history_today)
                    today.minusDays(1) -> view.context.getString(R.string.history_yesterday)
                    else -> dayFormat.format(date)
                }
            }
        }

        private inner class ReadingVH(private val b: ItemHistoryRowBinding) : RecyclerView.ViewHolder(b.root) {
            fun bind(row: HistoryRow.Reading) {
                val chapter = row.chapter
                b.title.text = chapter.manga.title
                b.chapter.text = if (row.more == 0) {
                    chapter.name
                } else {
                    b.root.context.getString(R.string.history_more, chapter.name, row.more)
                }
                b.time.text = chapter.lastReadAt?.toLongOrNull()?.let {
                    timeFormat.format(Instant.ofEpochSecond(it).atZone(ZoneId.systemDefault()))
                }
                b.cover.loadCover(null, resolveUrl(chapter.manga.cover))
                b.root.setOnClickListener { onOpenChapter(chapter) }
                b.cover.setOnClickListener { onOpenManga(chapter.manga) }
            }
        }
    }

    private companion object {
        const val PAGE_SIZE = 60
        const val MAX_RELOAD = 300
        val SPANISH = Locale("es", "ES")
        val MONTH_NAME: DateTimeFormatter = DateTimeFormatter.ofPattern("MMMM", SPANISH)
        val DAY_NAME: DateTimeFormatter = DateTimeFormatter.ofPattern("EEEE d", SPANISH)
    }
}

/** The pages of history and the month on screen, kept across a rotation. */
internal class HistoryModel : ViewModel() {
    val chapters = ArrayList<ChapterWithManga>()
    var hasMore = true
    var chosenMonth: YearMonth? = null
    var shownMonth: YearMonth? = null
    var monthPage: ReadingMonth? = null
    var stale = false
}
