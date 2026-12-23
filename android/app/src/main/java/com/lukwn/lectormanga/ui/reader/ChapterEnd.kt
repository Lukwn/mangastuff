package com.lukwn.lectormanga.ui.reader

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.databinding.ItemReaderEndPanelBinding
import com.lukwn.lectormanga.ui.common.ChapterLabel

/**
 * What the last page says: the chapter just read, the one that follows and how many are [left];
 * or, when the series is [finished], that [mangaTitle] is over.
 */
class ChapterEnd(
    val read: ChapterNavEntry?,
    val next: ChapterNavEntry?,
    val left: Int,
    val finished: Boolean = false,
    val mangaTitle: String = "",
)

class ChapterEndHolder(private val b: ItemReaderEndPanelBinding) : RecyclerView.ViewHolder(b.root) {
    constructor(parent: ViewGroup) :
        this(ItemReaderEndPanelBinding.inflate(LayoutInflater.from(parent.context), parent, false))

    fun bind(end: ChapterEnd, onNext: () -> Unit, onBack: () -> Unit, onFinish: () -> Unit = {}) {
        val context = b.root.context
        end.read?.let { showChapter(it, b.readMark, b.readTitle) }
        b.btnBackToManga.setOnClickListener { onBack() }

        val next = end.next
        if (end.finished) {
            b.nextMark.text = context.getString(R.string.ending_fin)
            show(b.nextTitle, context.getString(R.string.reader_finished, end.mangaTitle))
        } else if (next == null) {
            b.nextMark.text = context.getString(R.string.reader_no_more)
            show(b.nextTitle, context.getString(R.string.reader_no_more_chapters))
        } else {
            showChapter(next, b.nextMark, b.nextTitle)
        }
        show(b.nextLeft, if (end.left > 1 && !end.finished) context.getString(R.string.reader_left, end.left) else "")
        val action = when {
            end.finished -> onFinish
            next != null -> onNext
            else -> null
        }
        b.btnNextChapter.setText(if (end.finished) R.string.reader_see_ending else R.string.reader_continue)
        b.btnNextChapter.visibility = if (action == null) View.GONE else View.VISIBLE
        b.btnNextChapter.setOnClickListener { action?.invoke() }
        b.nextBlock.setOnClickListener(if (action == null) null else View.OnClickListener { action() })
        b.nextBlock.isClickable = action != null
    }

    private fun showChapter(chapter: ChapterNavEntry, mark: TextView, title: TextView) {
        val number = ChapterLabel.number(chapter.chapterNumber)
        mark.text = number ?: chapter.name
        show(title, if (number == null) "" else ChapterLabel.title(chapter.name, chapter.chapterNumber))
    }

    private fun show(view: TextView, text: String) {
        view.text = text
        view.visibility = if (text.isEmpty()) View.GONE else View.VISIBLE
    }
}
