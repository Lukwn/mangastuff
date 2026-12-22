package com.lukwn.lectormanga.ui.browse

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.FragmentManager
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.databinding.ItemHistoryRowBinding
import com.lukwn.lectormanga.databinding.SheetMatchSourcesBinding
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.loadCover
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import com.lukwn.lectormanga.ui.widget.SheetFragment

/** Where to open a title that several sources have. */
class MatchSourcesSheet : SheetFragment() {

    // Not kept across recreation (e.g. rotating the screen): the sheet just closes.
    private var match: MangaMatch? = null
    private var pending = 0
    /** Ids of the mangas that already have a row. */
    private val shown = HashSet<Int>()

    val matchKey: String? get() = match?.key

    private var _binding: SheetMatchSourcesBinding? = null
    private val binding get() = _binding!!

    override fun onCreateContent(inflater: LayoutInflater, parent: ViewGroup): View {
        _binding = SheetMatchSourcesBinding.inflate(inflater, parent, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        if (match == null) return dismissAllowingStateLoss()
        shown.clear()
        render()
    }

    /** Sources keep answering while the sheet is open. */
    fun update(match: MangaMatch?, pending: Int) {
        if (match != null) this.match = match
        this.pending = pending
        if (_binding != null) render()
    }

    private fun render() {
        val match = match ?: return
        val api = (requireActivity().application as LectorMangaApp).container.suwayomiApi

        binding.title.text = match.title
        // Rows on screen never move under the finger: new ones go below.
        match.entries.forEach { (manga, source) ->
            if (!shown.add(manga.id)) return@forEach
            val row = ItemHistoryRowBinding.inflate(layoutInflater, binding.entries, false)
            val coverUrl = api.resolveUrl(manga.thumbnailUrl)
            row.title.text = source.name
            row.chapter.text = FormatUtils.languageName(source.lang)
            row.time.text = if (manga.inLibrary) getString(R.string.search_in_library) else ""
            row.time.setTextColor(requireContext().getColor(R.color.success))
            // Its own cover: two different works may share a title.
            row.cover.loadCover(null, coverUrl)
            row.cover.contentDescription = null
            row.root.setOnClickListener {
                startActivity(MangaDetailActivity.createIntent(requireContext(), manga.id, manga.title, coverUrl))
                dismiss()
            }
            binding.entries.addView(row.root)
        }
        if (pending > 0) {
            binding.pending.text = resources.getQuantityString(R.plurals.search_pending_sources, pending, pending)
        }
        binding.pending.visibility = if (pending > 0) View.VISIBLE else View.GONE
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }

    companion object {
        const val TAG = "match_sources"

        /** [pending]: sources that have not answered yet. */
        fun show(fragmentManager: FragmentManager, match: MangaMatch, pending: Int) {
            MatchSourcesSheet()
                .also {
                    it.match = match
                    it.pending = pending
                }
                .show(fragmentManager, TAG)
        }
    }
}
