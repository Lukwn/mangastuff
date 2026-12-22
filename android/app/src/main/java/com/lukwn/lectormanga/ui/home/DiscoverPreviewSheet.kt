package com.lukwn.lectormanga.ui.home

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.FragmentManager
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import coil.load
import com.google.android.material.bottomsheet.BottomSheetDialogFragment
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.discover.DiscoverGenres
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.databinding.SheetDiscoverPreviewBinding
import com.lukwn.lectormanga.ui.browse.GlobalSearchActivity
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.toUiCard
import kotlinx.coroutines.launch

class DiscoverPreviewSheet : BottomSheetDialogFragment() {

    // Not kept across recreation (e.g. rotating the screen): the sheet just closes.
    private var media: DiscoverMedia? = null
    private var inLibrary = false
    private var onOpenSimilar: (DiscoverMedia) -> Unit = {}

    private var _binding: SheetDiscoverPreviewBinding? = null
    private val binding get() = _binding!!

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = SheetDiscoverPreviewBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val media = media ?: return dismissAllowingStateLoss()
        val container = (requireActivity().application as LectorMangaApp).container

        binding.title.text = media.displayTitle()
        binding.cover.load(media.bestCover())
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
            val recs = container.aniListApi.fetchRecommendations(media.id)
                .filter { it.id !in container.recommendations.hidden.value }
            if (_binding == null || recs.isEmpty()) return@launch
            val recById = recs.associateBy { it.id.toString() }
            binding.similarTitle.visibility = View.VISIBLE
            binding.rvSimilar.visibility = View.VISIBLE
            binding.rvSimilar.layoutManager = LinearLayoutManager(requireContext(), LinearLayoutManager.HORIZONTAL, false)
            val adapter = MangaCardAdapter(fixedWidthDp = 115) { card ->
                val target = recById[card.key] ?: return@MangaCardAdapter
                dismiss()
                onOpenSimilar(target)
            }
            binding.rvSimilar.adapter = adapter
            adapter.submitList(recs.map { it.toUiCard() })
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
