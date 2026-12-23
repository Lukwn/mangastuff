package com.lukwn.lectormanga.ui.home

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.FragmentManager
import androidx.lifecycle.lifecycleScope
import com.lukwn.lectormanga.AppContainer
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.discover.DiscoverGenres
import com.lukwn.lectormanga.data.discover.LibraryIndex
import com.lukwn.lectormanga.data.discover.storyOf
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.RelationEdge
import com.lukwn.lectormanga.databinding.SheetDiscoverPreviewBinding
import com.lukwn.lectormanga.ui.browse.GlobalSearchActivity
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.setUpCoverRow
import com.lukwn.lectormanga.ui.common.toUiCard
import com.lukwn.lectormanga.ui.widget.SheetFragment
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

class DiscoverPreviewSheet : SheetFragment() {

    // Not kept across recreation (e.g. rotating the screen): the sheet just closes.
    private var media: DiscoverMedia? = null
    private var inLibrary = false
    private var onOpenSimilar: (DiscoverMedia) -> Unit = {}

    private var _binding: SheetDiscoverPreviewBinding? = null
    private val binding get() = _binding!!

    override fun onCreateContent(inflater: LayoutInflater, parent: ViewGroup): View {
        _binding = SheetDiscoverPreviewBinding.inflate(inflater, parent, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val media = media ?: return dismissAllowingStateLoss()
        val container = (requireActivity().application as LectorMangaApp).container

        binding.title.text = media.displayTitle()
        binding.art.show(media.bestCover())
        val metaParts = buildList {
            media.averageScore?.let { add("★ $it%") }
            media.countryOfOrigin?.let { add(it) }
            when (media.status) {
                "RELEASING" -> add("En emisión")
                "FINISHED" -> add("Finalizado")
                else -> {}
            }
            media.chapters?.let { add("$it caps.") }
        }
        binding.meta.text = metaParts.joinToString(" · ")
        binding.genres.text = media.genres.take(5).joinToString(" · ") { DiscoverGenres.label(it) }
        binding.synopsis.text = FormatUtils.stripHtml(media.description).ifEmpty { "Sin sinopsis disponible." }

        binding.btnSearchExtensions.setOnClickListener {
            val intent = GlobalSearchActivity.createIntent(
                context = requireContext(),
                query = media.displayTitle(),
                altTitles = media.altTitles(),
            )
            startActivity(intent)
            dismiss()
        }

        binding.btnNotInterested.visibility = if (inLibrary) View.GONE else View.VISIBLE
        binding.btnNotInterested.setOnClickListener {
            val hide = media.id !in container.recommendations.hidden.value
            HiddenMedia.set(requireContext(), media.id, media.displayTitle(), hide)
        }
        viewLifecycleOwner.lifecycleScope.launch {
            container.recommendations.hidden.collect { hidden ->
                binding.btnNotInterested.setText(
                    if (media.id in hidden) R.string.home_not_interested_undo else R.string.home_not_interested,
                )
            }
        }

        lifecycleScope.launch {
            // Extras both: after failing there is nothing to show.
            val extras = try {
                container.aniListApi.fetchRelated(media.id)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                return@launch
            }
            showRelations(container, extras.relations)
            val recs = extras.recommendations.filter { it.id !in container.recommendations.hidden.value }
            if (_binding == null || recs.isEmpty()) return@launch
            val recById = recs.associateBy { it.id.toString() }
            binding.similarTitle.visibility = View.VISIBLE
            binding.rvSimilar.visibility = View.VISIBLE
            binding.rvSimilar.setUpCoverRow()
            val adapter = MangaCardAdapter(fixedWidthDp = 122) { card ->
                val target = recById[card.key] ?: return@MangaCardAdapter
                dismiss()
                onOpenSimilar(target)
            }
            binding.rvSimilar.adapter = adapter
            adapter.submitList(recs.map { it.toUiCard() })
        }
    }

    private suspend fun showRelations(container: AppContainer, relations: List<RelationEdge>) {
        if (relations.isEmpty()) return
        // For the titles of what is owned; without it, AniList's.
        val library = try {
            LibraryIndex(container.suwayomiApi.libraryMangas(), System.currentTimeMillis() / 1000L)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            null
        }
        val rows = storyRows(storyOf(relations) { library?.contains(it) == true }, library)
        _binding?.story?.showStory(rows) { link ->
            dismiss()
            onOpenSimilar(link.media)
        }
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }

    companion object {
        fun show(
            fragmentManager: FragmentManager,
            media: DiscoverMedia,
            inLibrary: Boolean,
            onOpenSimilar: (DiscoverMedia) -> Unit,
        ) {
            DiscoverPreviewSheet().also {
                it.media = media
                it.inLibrary = inLibrary
                it.onOpenSimilar = onOpenSimilar
            }.show(fragmentManager, "discover_preview")
        }
    }
}
