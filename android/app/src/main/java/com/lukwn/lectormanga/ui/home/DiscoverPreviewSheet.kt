package com.lukwn.lectormanga.ui.home

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import coil.load
import com.google.android.material.bottomsheet.BottomSheetDialogFragment
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.databinding.SheetDiscoverPreviewBinding
import com.lukwn.lectormanga.ui.browse.GlobalSearchActivity
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.MangaCardAdapter
import com.lukwn.lectormanga.ui.common.UiMangaCard
import kotlinx.coroutines.launch

class DiscoverPreviewSheet(
    private val media: DiscoverMedia,
    private val onOpenSimilar: (DiscoverMedia) -> Unit,
) : BottomSheetDialogFragment() {

    private var _binding: SheetDiscoverPreviewBinding? = null
    private val binding get() = _binding!!

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = SheetDiscoverPreviewBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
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
        binding.genres.text = media.genres.take(5).joinToString(" · ")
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

        lifecycleScope.launch {
            val recs = container.aniListApi.fetchRecommendations(media.id)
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
            adapter.submitList(
                recs.map {
                    UiMangaCard(
                        key = it.id.toString(),
                        title = it.displayTitle(),
                        coverUrl = it.bestCover(),
                        secondaryBadge = it.averageScore?.let { s -> "$s%" },
                    )
                },
            )
        }
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }
}
