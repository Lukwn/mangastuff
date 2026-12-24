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
    /** Set at the end of a series read inside the weekly issue. */
    val issue: IssueTurn? = null,
    val inIssue: Boolean = false,
) {
    /** Passing the last page leaves the chapters of this manga. */
    val leaves: Boolean get() = finished || issue != null
}

/** What comes after a series in the issue; with no [title], its end. */
class IssueTurn(val number: Int, val mark: String? = null, val title: String? = null)

class ChapterEndHolder(private val b: ItemReaderEndPanelBinding) : RecyclerView.ViewHolder(b.root) {
    constructor(parent: ViewGroup) :
        this(ItemReaderEndPanelBinding.inflate(LayoutInflater.from(parent.context), parent, false))

    /** With [onTap], what is not a button follows the tap zones, like a page. */
    fun bind(
        end: ChapterEnd,
        onNext: () -> Unit,
        onBack: () -> Unit,
        onFinish: () -> Unit = {},
        onTap: ((Float) -> Unit)? = null,
    ) {
        // Reached by what the children leave: the white block, and the next one when it opens nothing.
        onTap?.let { attachTapDetector(b.root, b.root, it, consumes = true) }
        val context = b.root.context
        b.btnBackToManga.setText(if (end.inIssue) R.string.issue_back else R.string.reader_back_to_manga)
        end.read?.let { showChapter(it, b.readMark, b.readTitle) }
        b.btnBackToManga.setOnClickListener { onBack() }

        val next = end.next
        val issue = end.issue
        if (issue != null) {
            b.nextMark.text = issue.mark ?: context.getString(R.string.ending_fin)
            show(b.nextTitle, issue.title ?: context.getString(R.string.issue_end, issue.number))
        } else if (end.finished) {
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
            end.leaves -> onFinish
            next != null -> onNext
            else -> null
        }
        b.btnNextChapter.setText(
            when {
                issue?.title != null -> R.string.issue_next_series
                issue != null -> R.string.issue_close
                end.finished -> R.string.reader_see_ending
                else -> R.string.reader_continue
            },
        )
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
