package com.lukwn.lectormanga.ui.downloads

import android.annotation.SuppressLint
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
import androidx.recyclerview.widget.ConcatAdapter
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.lukwn.lectormanga.LectorMangaApp
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.db.DownloadTaskEntity
import com.lukwn.lectormanga.data.db.LocalMangaSummary
import com.lukwn.lectormanga.databinding.FragmentDownloadsBinding
import com.lukwn.lectormanga.databinding.ItemDownloadTaskBinding
import com.lukwn.lectormanga.databinding.ItemDownloadsHeaderBinding
import com.lukwn.lectormanga.databinding.ItemDownloadsLocalTitleBinding
import com.lukwn.lectormanga.databinding.ItemLocalMangaBinding
import com.lukwn.lectormanga.ui.common.Dialogs
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.common.ImportMessages
import com.lukwn.lectormanga.ui.common.loadCover
import com.lukwn.lectormanga.ui.common.readable
import com.lukwn.lectormanga.ui.manga.MangaDetailActivity
import com.lukwn.lectormanga.ui.widget.ViewAdapter
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch

class DownloadsFragment : Fragment() {

    private var _binding: ItemDownloadsHeaderBinding? = null
    private val binding get() = _binding!!
    private var _localTitle: ItemDownloadsLocalTitleBinding? = null
    private val localTitle get() = _localTitle!!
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
                Toast.makeText(requireContext(), "Error: ${err.readable()}", Toast.LENGTH_LONG).show()
            }
    }

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        val list = FragmentDownloadsBinding.inflate(inflater, container, false).root
        // Its rows are created below and take their size from it.
        list.layoutManager = LinearLayoutManager(requireContext())
        _binding = ItemDownloadsHeaderBinding.inflate(inflater, list, false)
        _localTitle = ItemDownloadsLocalTitleBinding.inflate(inflater, list, false)
        return list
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

        val localAdapter = LocalMangaAdapter(
            onClick = { item ->
                startActivity(MangaDetailActivity.createIntent(requireContext(), item.id, item.title, item.thumbnailUrl))
            },
            onDelete = { item ->
                Dialogs.builder(requireContext())
                    .setTitle(item.title)
                    .setMessage("¿Borrar todos los capítulos descargados localmente de este manga?")
                    .setPositiveButton(R.string.action_delete) { _, _ ->
                        viewLifecycleOwner.lifecycleScope.launch { container.downloadManager.deleteLocalManga(item.id) }
                    }
                    .setNegativeButton(R.string.action_cancel, null)
                    .show()
            },
        )
        // After a rotation the place in the list comes back only once its rows have.
        queueAdapter.stateRestorationPolicy = RecyclerView.Adapter.StateRestorationPolicy.PREVENT
        localAdapter.stateRestorationPolicy = RecyclerView.Adapter.StateRestorationPolicy.PREVENT
        (view as RecyclerView).apply {
            itemAnimator = null
            adapter = ConcatAdapter(ViewAdapter(binding.root), queueAdapter, ViewAdapter(localTitle.root), localAdapter)
        }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch {
                    val wifiOnly = container.prefs.downloadWifiOnly
                    combine(
                        container.db.downloadDao().observeAll(),
                        container.downloadNetwork.metered,
                    ) { tasks, metered -> tasks to (wifiOnly && metered) }.collect { (tasks, noWifi) ->
                        queueAdapter.submitList(tasks.map { QueueRow(it, noWifi && it.isActive()) }) {
                            queueAdapter.stateRestorationPolicy = RecyclerView.Adapter.StateRestorationPolicy.ALLOW
                        }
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
                        localAdapter.submitList(list) {
                            localAdapter.stateRestorationPolicy = RecyclerView.Adapter.StateRestorationPolicy.ALLOW
                        }
                        localTitle.localEmptyText.visibility = if (list.isEmpty()) View.VISIBLE else View.GONE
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
                    val library = container.db.localLibraryDao()
                    combine(library.observeTotalChapters(), library.observeTotalBytes()) { count, bytes ->
                        "$count capítulos · ${FormatUtils.formatBytes(bytes)} en archivos .cbz"
                    }.collect { binding.storageStatsText.text = it }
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
            binding.btnPickFolder.text = getString(R.string.downloads_folder_change)
        } else {
            binding.folderPathText.text = getString(R.string.downloads_folder_unset)
            binding.btnPickFolder.text = getString(R.string.downloads_folder_pick)
        }
    }

    override fun onDestroyView() {
        super.onDestroyView()
        _binding = null
        _localTitle = null
    }

    private data class QueueRow(val task: DownloadTaskEntity, val waiting: Boolean)

    private class QueueAdapter(
        private val onCancel: (DownloadTaskEntity) -> Unit,
    ) : ListAdapter<QueueRow, QueueAdapter.VH>(byId { it.task.chapterId }) {

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH =
            VH(ItemDownloadTaskBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun onBindViewHolder(holder: VH, position: Int) {
            val (t, waiting) = getItem(position)
            holder.binding.title.text = "${t.mangaTitle} — ${t.chapterName}"
            holder.binding.subtitle.text = if (waiting) {
                holder.itemView.context.getString(R.string.downloads_waiting_wifi)
            } else when (t.status) {
                DownloadTaskEntity.STATUS_DOWNLOADING ->
                    if (t.totalPages > 0) "Descargando ${t.downloadedPages} / ${t.totalPages}…" else "Obteniendo páginas…"
                DownloadTaskEntity.STATUS_QUEUED -> "En cola"
                DownloadTaskEntity.STATUS_FAILED -> t.errorMessage ?: "Error"
                DownloadTaskEntity.STATUS_CANCELLED -> "Cancelado"
                else -> t.status
            }
            holder.binding.progress.visibility =
                if (t.status == DownloadTaskEntity.STATUS_DOWNLOADING && !waiting) View.VISIBLE else View.GONE
            holder.binding.progress.max = t.totalPages.coerceAtLeast(1)
            holder.binding.progress.progress = t.downloadedPages
            holder.binding.btnCancel.setOnClickListener { onCancel(t) }
        }

        class VH(val binding: ItemDownloadTaskBinding) : RecyclerView.ViewHolder(binding.root)
    }

    private class LocalMangaAdapter(
        private val onClick: (LocalMangaSummary) -> Unit,
        private val onDelete: (LocalMangaSummary) -> Unit,
    ) : ListAdapter<LocalMangaSummary, LocalMangaAdapter.VH>(byId { it.id }) {

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH =
            VH(ItemLocalMangaBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun onBindViewHolder(holder: VH, position: Int) {
            val item = getItem(position)
            holder.binding.title.text = item.title
            holder.binding.meta.text = "${item.chapterCount} caps. · ${FormatUtils.formatBytes(item.totalBytes)}"
            holder.binding.cover.loadCover(item.coverLocalPath, null)
            holder.binding.root.setOnClickListener { onClick(item) }
            holder.binding.btnDelete.setOnClickListener { onDelete(item) }
        }

        class VH(val binding: ItemLocalMangaBinding) : RecyclerView.ViewHolder(binding.root)
    }

    private companion object {
        fun DownloadTaskEntity.isActive() =
            status == DownloadTaskEntity.STATUS_QUEUED || status == DownloadTaskEntity.STATUS_DOWNLOADING

        /** Each page downloaded changes one row: only that one is drawn again. */
        fun <T : Any> byId(id: (T) -> Int) = object : DiffUtil.ItemCallback<T>() {
            override fun areItemsTheSame(oldItem: T, newItem: T) = id(oldItem) == id(newItem)

            @SuppressLint("DiffUtilEquals") // Only used with data classes.
            override fun areContentsTheSame(oldItem: T, newItem: T) = oldItem == newItem
        }
    }
}
