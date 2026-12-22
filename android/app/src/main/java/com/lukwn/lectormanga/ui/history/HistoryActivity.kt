package com.lukwn.lectormanga.ui.history

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.network.ChapterManga
import com.lukwn.lectormanga.data.network.ChapterWithManga
import com.lukwn.lectormanga.databinding.ActivityHistoryBinding
import com.lukwn.lectormanga.databinding.ItemHistoryRowBinding
import com.lukwn.lectormanga.ui.common.WindowInsetsHelper
import com.lukwn.lectormanga.ui.common.loadCover
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import java.time.Instant
import java.time.LocalDate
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
    private val chapters = ArrayList<ChapterWithManga>()
    private var hasMore = true
    private var loading: Job? = null
    private lateinit var adapter: HistoryAdapter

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
            onOpenManga = {
                val cover = container.suwayomiApi.resolveUrl(it.thumbnailUrl)
                startActivity(MangaDetailActivity.createIntent(this, it.id, it.title, cover))
            },
        )
        val layout = LinearLayoutManager(this)
        binding.rvHistory.layoutManager = layout
        binding.rvHistory.adapter = adapter
        binding.rvHistory.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrolled(recyclerView: RecyclerView, dx: Int, dy: Int) {
                if (dy > 0 && layout.findLastVisibleItemPosition() >= adapter.itemCount - 8) load(reset = false)
            }
        })
        load(reset = true)
    }

    override fun onRestart() {
        super.onRestart()
        // Back from the reader: what was just read goes first.
        load(reset = true)
    }

    private fun load(reset: Boolean) {
        if (reset) loading?.cancel() else if (!hasMore || loading?.isActive == true) return
        loading = lifecycleScope.launch {
            if (chapters.isEmpty()) showStatus(getString(R.string.history_loading))
            val offset = if (reset) 0 else chapters.size
            try {
                val page = container.suwayomiApi.history(offset, PAGE_SIZE)
                if (reset) chapters.clear()
                hasMore = page.size == PAGE_SIZE
                // Reading elsewhere shifts the pages: the same chapter can come twice.
                val known = chapters.mapTo(HashSet()) { it.id }
                chapters += page.filter { it.id !in known }
                adapter.submit(HistoryRows.build(chapters, ZoneId.systemDefault()))
                showStatus(if (chapters.isEmpty()) getString(R.string.history_empty) else null)
            } catch (e: java.util.concurrent.CancellationException) {
                throw e
            } catch (e: Exception) {
                if (chapters.isEmpty()) showStatus(getString(R.string.history_failed, e.message))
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
                b.cover.loadCover(null, resolveUrl(chapter.manga.thumbnailUrl))
                b.root.setOnClickListener { onOpenChapter(chapter) }
                b.cover.setOnClickListener { onOpenManga(chapter.manga) }
            }
        }
    }

    private companion object {
        const val PAGE_SIZE = 60
    }
}
