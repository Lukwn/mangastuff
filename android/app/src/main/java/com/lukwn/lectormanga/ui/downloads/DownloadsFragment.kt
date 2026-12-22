package com.lukwn.lectormanga.ui.downloads

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.fragment.app.Fragment
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import coil.load
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.db.DownloadTaskEntity
import com.lukwn.lectormanga.data.db.LocalMangaSummary
import com.lukwn.lectormanga.databinding.FragmentDownloadsBinding
import com.lukwn.lectormanga.databinding.ItemDownloadTaskBinding
import com.lukwn.lectormanga.databinding.ItemLocalMangaBinding
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.ImportMessages
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import java.io.File
import kotlinx.coroutines.launch

class DownloadsFragment : Fragment() {

    private var _binding: FragmentDownloadsBinding? = null
    private val binding get() = _binding!!
    private val container get() = (requireActivity().application as LectorMangaApp).container

    private val folderPicker = registerForActivityResult(
        ActivityResultContracts.OpenDocumentTree(),
    ) { uri ->
        if (uri == null) return@registerForActivityResult
        runCatching { container.safStorage.persistTreePermission(uri) }
            .onSuccess {
                updateFolderCard()
                Toast.makeText(requireContext(), "Carpeta configurada", Toast.LENGTH_SHORT).show()
                scanFolder(quiet = true)
            }
            .onFailure { err ->
                Toast.makeText(requireContext(), "Error: ${err.message}", Toast.LENGTH_LONG).show()
            }
    }

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = FragmentDownloadsBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        updateFolderCard()

        binding.btnPickFolder.setOnClickListener { folderPicker.launch(null) }
        binding.btnScanFolder.setOnClickListener { scanFolder(quiet = false) }
        // The library is empty after reinstalling, but the files are still in the folder.
        if (container.libraryImporter.needsFirstScan()) scanFolder(quiet = true)
        binding.btnRetryFailed.setOnClickListener {
            viewLifecycleOwner.lifecycleScope.launch { container.downloadManager.retryFailed() }
        }
        binding.btnClearQueue.setOnClickListener {
            viewLifecycleOwner.lifecycleScope.launch { container.downloadManager.cancelAll() }
        }

        val queueAdapter = QueueAdapter { task ->
            viewLifecycleOwner.lifecycleScope.launch { container.downloadManager.cancelChapter(task.chapterId) }
        }
        binding.rvQueue.layoutManager = LinearLayoutManager(requireContext())
        binding.rvQueue.adapter = queueAdapter

        val localAdapter = LocalMangaAdapter(
            onClick = { item ->
                startActivity(MangaDetailActivity.createIntent(requireContext(), item.id, item.title, item.thumbnailUrl))
            },
            onDelete = { item ->
                MaterialAlertDialogBuilder(requireContext())
                    .setTitle(item.title)
                    .setMessage("¿Borrar todos los capítulos descargados localmente de este manga?")
                    .setPositiveButton(R.string.action_delete) { _, _ ->
                        viewLifecycleOwner.lifecycleScope.launch { container.downloadManager.deleteLocalManga(item.id) }
                    }
                    .setNegativeButton(R.string.action_cancel, null)
                    .show()
            },
        )
        binding.rvLocal.layoutManager = LinearLayoutManager(requireContext())
        binding.rvLocal.adapter = localAdapter

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch {
                    container.db.downloadDao().observeAll().collect { tasks ->
                        queueAdapter.submit(tasks)
                        val empty = tasks.isEmpty()
                        binding.queueEmptyText.visibility = if (empty) View.VISIBLE else View.GONE
                        binding.btnClearQueue.visibility = if (empty) View.GONE else View.VISIBLE
                        val hasFailed = tasks.any {
                            it.status == DownloadTaskEntity.STATUS_FAILED || it.status == DownloadTaskEntity.STATUS_CANCELLED
                        }
                        binding.btnRetryFailed.visibility = if (hasFailed) View.VISIBLE else View.GONE
                    }
                }
                launch {
                    container.db.localLibraryDao().observeDownloadedSummaries().collect { list ->
                        localAdapter.submit(list)
                        binding.localEmptyText.visibility = if (list.isEmpty()) View.VISIBLE else View.GONE
                    }
                }
                launch {
                    container.libraryImporter.running.collect { running ->
                        binding.btnScanFolder.isEnabled = !running
                        binding.btnScanFolder.setText(
                            if (running) R.string.downloads_scanning else R.string.downloads_scan_folder,
                        )
                    }
                }
                launch {
                    container.db.localLibraryDao().observeTotalBytes().collect { bytes ->
                        val chCount = container.db.localLibraryDao().getAllChapters().size
                        binding.storageStatsText.text = "$chCount capítulos · ${FormatUtils.formatBytes(bytes)} en archivos .cbz"
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (_binding != null) updateFolderCard()
    }

    private fun scanFolder(quiet: Boolean) {
        val appContext = requireContext().applicationContext
        container.libraryImporter.start { result -> ImportMessages.show(appContext, result, quiet) }
    }

    private fun updateFolderCard() {
        val valid = container.safStorage.hasValidDownloadFolder()
        binding.btnScanFolder.visibility = if (valid) View.VISIBLE else View.GONE
        val label = container.safStorage.getTreeLabel()
        if (valid && !label.isNullOrBlank()) {
            binding.folderPathText.text = label
            binding.folderPathText.setTextColor(requireContext().getColor(R.color.text_primary))
            binding.btnPickFolder.text = getString(R.string.downloads_folder_change)
        } else {
            binding.folderPathText.text = getString(R.string.downloads_folder_unset)
            binding.folderPathText.setTextColor(requireContext().getColor(R.color.warning))
            binding.btnPickFolder.text = getString(R.string.downloads_folder_pick)
        }
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
    }

    private class QueueAdapter(
        private val onCancel: (DownloadTaskEntity) -> Unit,
    ) : RecyclerView.Adapter<QueueAdapter.VH>() {
        private var items: List<DownloadTaskEntity> = emptyList()

        fun submit(list: List<DownloadTaskEntity>) {
            items = list
            notifyDataSetChanged()
        }

        override fun getItemCount(): Int = items.size

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH =
            VH(ItemDownloadTaskBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun onBindViewHolder(holder: VH, position: Int) {
            val t = items[position]
            holder.binding.title.text = "${t.mangaTitle} — ${t.chapterName}"
            holder.binding.subtitle.text = when (t.status) {
                DownloadTaskEntity.STATUS_DOWNLOADING ->
                    if (t.totalPages > 0) "Descargando ${t.downloadedPages} / ${t.totalPages}…" else "Obteniendo páginas…"
                DownloadTaskEntity.STATUS_QUEUED -> "En cola"
                DownloadTaskEntity.STATUS_FAILED -> t.errorMessage ?: "Error"
                DownloadTaskEntity.STATUS_CANCELLED -> "Cancelado"
                else -> t.status
            }
            holder.binding.progress.isIndeterminate = t.totalPages == 0 && t.status == DownloadTaskEntity.STATUS_DOWNLOADING
            holder.binding.progress.max = t.totalPages.coerceAtLeast(1)
            holder.binding.progress.progress = t.downloadedPages
            holder.binding.btnCancel.setOnClickListener { onCancel(t) }
        }

        class VH(val binding: ItemDownloadTaskBinding) : RecyclerView.ViewHolder(binding.root)
    }

    private class LocalMangaAdapter(
        private val onClick: (LocalMangaSummary) -> Unit,
        private val onDelete: (LocalMangaSummary) -> Unit,
    ) : RecyclerView.Adapter<LocalMangaAdapter.VH>() {
        private var items: List<LocalMangaSummary> = emptyList()

        fun submit(list: List<LocalMangaSummary>) {
            items = list
            notifyDataSetChanged()
        }

        override fun getItemCount(): Int = items.size

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH =
            VH(ItemLocalMangaBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun onBindViewHolder(holder: VH, position: Int) {
            val item = items[position]
            holder.binding.title.text = item.title
            holder.binding.meta.text = "${item.chapterCount} caps. · ${FormatUtils.formatBytes(item.totalBytes)}"
            val file = item.coverLocalPath?.let { File(it) }?.takeIf { it.exists() }
            if (file != null) holder.binding.cover.load(file) else holder.binding.cover.setImageDrawable(null)
            holder.binding.root.setOnClickListener { onClick(item) }
            holder.binding.btnDelete.setOnClickListener { onDelete(item) }
        }

        class VH(val binding: ItemLocalMangaBinding) : RecyclerView.ViewHolder(binding.root)
    }
}
