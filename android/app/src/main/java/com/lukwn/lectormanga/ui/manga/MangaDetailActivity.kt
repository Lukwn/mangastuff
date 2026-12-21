package com.lukwn.lectormanga.ui.manga

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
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
import com.lukwn.lectormanga.data.db.LocalChapterEntity
import com.lukwn.lectormanga.data.network.Chapter
import com.lukwn.lectormanga.data.network.MangaDetail
import com.lukwn.lectormanga.databinding.ActivityMangaDetailBinding
import com.lukwn.lectormanga.databinding.ItemChapterRowBinding
import com.lukwn.lectormanga.ui.browse.GlobalSearchActivity
import com.lukwn.lectormanga.ui.common.FormatUtils
import com.lukwn.lectormanga.ui.reader.ReaderActivity
import java.io.File
import kotlinx.coroutines.launch

class MangaDetailActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMangaDetailBinding
    private val container get() = (application as LectorMangaApp).container

    private var mangaId: Int = 0
    private var mangaTitle: String = ""
    private var mangaThumbUrl: String? = null
    private var detail: MangaDetail? = null
    private var remoteChapters: List<Chapter> = emptyList()
    private var localChaptersMap: Map<Int, LocalChapterEntity> = emptyMap()
    private var taskMap: Map<Int, DownloadTaskEntity> = emptyMap()
    private var pendingDownloadChapters: List<Chapter>? = null
    private var descriptionExpanded = false
    private var offlineActive = false

    private lateinit var adapter: ChapterAdapter

    private val folderPickerLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocumentTree(),
    ) { uri ->
        if (uri == null) {
            pendingDownloadChapters = null
            return@registerForActivityResult
        }
        runCatching { container.safStorage.persistTreePermission(uri) }
            .onSuccess { label ->
                Toast.makeText(this, "Carpeta guardada: $label", Toast.LENGTH_SHORT).show()
                val toQueue = pendingDownloadChapters
                pendingDownloadChapters = null
                if (!toQueue.isNullOrEmpty()) {
                    enqueueWithFolderCheck(toQueue)
                }
            }
            .onFailure { err ->
                pendingDownloadChapters = null
                Toast.makeText(this, "No se pudo guardar la carpeta: ${err.message}", Toast.LENGTH_LONG).show()
            }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMangaDetailBinding.inflate(layoutInflater)
        setContentView(binding.root)

        mangaId = intent.getIntExtra(EXTRA_MANGA_ID, 0)
        mangaTitle = intent.getStringExtra(EXTRA_TITLE).orEmpty()
        mangaThumbUrl = intent.getStringExtra(EXTRA_THUMB_URL)

        binding.toolbarTitle.text = mangaTitle
        binding.mangaTitle.text = mangaTitle
        binding.btnBack.setOnClickListener { finish() }
        binding.btnRefresh.setOnClickListener { fetchRemote(force = true) }
        binding.swipeRefresh.setOnRefreshListener { fetchRemote(force = true) }
        binding.btnDownloadMenu.setOnClickListener { showBulkDownloadMenu() }
        binding.btnSearchOther.setOnClickListener {
            startActivity(GlobalSearchActivity.createIntent(this, mangaTitle))
        }
        binding.description.setOnClickListener {
            descriptionExpanded = !descriptionExpanded
            binding.description.maxLines = if (descriptionExpanded) 100 else 4
        }

        binding.btnLibrary.setOnClickListener { toggleInLibrary() }
        binding.btnCategories.setOnClickListener { showCategoriesDialog() }
        binding.btnRead.setOnClickListener { openPrimaryChapter() }

        binding.chipSort.text = if (container.prefs.mangaNewestFirst) "Recientes" else "Antiguos"
        binding.chipSort.setOnClickListener {
            container.prefs.mangaNewestFirst = !container.prefs.mangaNewestFirst
            binding.chipSort.text = if (container.prefs.mangaNewestFirst) "Recientes" else "Antiguos"
            renderChapters()
        }
        binding.chipHideRead.isChecked = container.prefs.mangaHideRead
        binding.chipHideRead.setOnCheckedChangeListener { _, checked ->
            container.prefs.mangaHideRead = checked
            renderChapters()
        }

        adapter = ChapterAdapter(
            onClick = { ch -> startActivity(ReaderActivity.createIntent(this, mangaId, mangaTitle, ch.id)) },
            onLongClick = { ch -> showChapterOptions(ch) },
            onDownloadAction = { ch -> handleChapterDownloadClick(ch) },
        )
        binding.rvChapters.layoutManager = LinearLayoutManager(this)
        binding.rvChapters.adapter = adapter

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch {
                    container.db.localLibraryDao().observeChaptersForManga(mangaId).collect { list ->
                        localChaptersMap = list.associateBy { it.id }
                        if (remoteChapters.isEmpty()) renderChapters() else adapter.notifyState(localChaptersMap, taskMap)
                    }
                }
                launch {
                    container.db.downloadDao().observeForManga(mangaId).collect { list ->
                        taskMap = list.associateBy { it.chapterId }
                        adapter.notifyState(localChaptersMap, taskMap)
                    }
                }
            }
        }

        loadCacheFirst()
    }

    private fun loadCacheFirst() {
        lifecycleScope.launch {
            val localManga = container.db.localLibraryDao().getManga(mangaId)
            if (localManga != null) {
                mangaTitle = localManga.title
                binding.toolbarTitle.text = localManga.title
                binding.mangaTitle.text = localManga.title
                binding.mangaAuthor.text = localManga.author.orEmpty()
                binding.mangaMeta.text = listOfNotNull(localManga.status, localManga.sourceName).joinToString(" · ")
                binding.description.text = FormatUtils.stripHtml(localManga.description)
                localManga.coverLocalPath?.let { File(it) }?.takeIf { it.exists() }?.let {
                    binding.cover.load(it)
                }
            } else if (!mangaThumbUrl.isNullOrBlank()) {
                binding.cover.load(mangaThumbUrl)
            }

            if (container.prefs.offlineMode) {
                offlineActive = true
                binding.offlineBanner.visibility = View.VISIBLE
                renderChapters()
                return@launch
            }

            try {
                val cached = container.suwayomiApi.manga(mangaId)
                val cachedChapters = container.suwayomiApi.mangaChapters(mangaId)
                offlineActive = false
                binding.offlineBanner.visibility = View.GONE
                bindDetail(cached)
                remoteChapters = cachedChapters

                val stale = (System.currentTimeMillis() / 1000L) - (cached.chaptersLastFetchedAt?.toLongOrNull() ?: 0L) > 86_400L
                if (!cached.initialized || cachedChapters.isEmpty()) {
                    fetchRemote(force = false)
                } else {
                    renderChapters()
                    if (stale) fetchRemote(force = false, silent = true)
                }
            } catch (_: Throwable) {
                offlineActive = true
                binding.offlineBanner.visibility = View.VISIBLE
                renderChapters()
            }
        }
    }

    private fun fetchRemote(force: Boolean, silent: Boolean = false) {
        if (container.prefs.offlineMode && !force) {
            binding.swipeRefresh.isRefreshing = false
            return
        }
        if (!silent) {
            binding.chaptersStatus.visibility = View.VISIBLE
            binding.chaptersStatus.text = getString(R.string.manga_fetching_chapters)
        }
        lifecycleScope.launch {
            runCatching {
                container.suwayomiApi.fetchMangaAndChapters(mangaId, fetchManga = true, fetchChapters = true)
            }.onSuccess { res ->
                offlineActive = false
                binding.offlineBanner.visibility = View.GONE
                binding.chaptersStatus.visibility = View.GONE
                bindDetail(res.manga)
                remoteChapters = res.chapters.sortedByDescending { it.sourceOrder }
                renderChapters()
            }.onFailure { err ->
                if (!silent) {
                    binding.chaptersStatus.visibility = View.VISIBLE
                    binding.chaptersStatus.text = "No se pudo actualizar: ${err.message}"
                }
            }
            binding.swipeRefresh.isRefreshing = false
        }
    }

    private fun bindDetail(m: MangaDetail) {
        detail = m
        mangaTitle = m.title
        mangaThumbUrl = container.suwayomiApi.resolveUrl(m.thumbnailUrl)
        binding.toolbarTitle.text = m.title
        binding.mangaTitle.text = m.title
        binding.mangaAuthor.text = m.author.orEmpty()
        binding.mangaMeta.text = listOfNotNull(m.status, m.source?.displayName).joinToString(" · ")
        binding.description.text = FormatUtils.stripHtml(m.description)
        binding.cover.load(mangaThumbUrl)
        binding.btnLibrary.text = getString(if (m.inLibrary) R.string.manga_in_library else R.string.manga_add_library)
        binding.btnCategories.visibility = if (m.inLibrary) View.VISIBLE else View.GONE
    }

    private fun currentChapterList(): List<Chapter> {
        return if (remoteChapters.isNotEmpty()) {
            remoteChapters
        } else {
            localChaptersMap.values.sortedByDescending { it.sourceOrder }.map {
                Chapter(
                    id = it.id,
                    mangaId = it.mangaId,
                    name = it.name,
                    chapterNumber = it.chapterNumber,
                    sourceOrder = it.sourceOrder,
                    scanlator = it.scanlator,
                    uploadDate = it.uploadDateMs.toString(),
                    isRead = it.isRead,
                    isBookmarked = it.isBookmarked,
                    isDownloaded = true,
                    lastPageRead = it.lastPageRead,
                    pageCount = it.pageCount,
                )
            }
        }
    }

    private fun renderChapters() {
        val base = currentChapterList()
        val hideRead = container.prefs.mangaHideRead
        val newest = container.prefs.mangaNewestFirst
        val filtered = base
            .filter { ch ->
                val isRead = localChaptersMap[ch.id]?.isRead == true || ch.isRead
                !hideRead || !isRead
            }
            .let { if (newest) it.sortedByDescending { c -> c.sourceOrder } else it.sortedBy { c -> c.sourceOrder } }

        binding.chaptersCount.text = "${getString(R.string.manga_chapters)} (${base.size})"
        if (filtered.isEmpty() && binding.chaptersStatus.visibility != View.VISIBLE) {
            binding.chaptersStatus.visibility = View.VISIBLE
            binding.chaptersStatus.text = getString(R.string.manga_no_chapters)
        } else if (filtered.isNotEmpty()) {
            binding.chaptersStatus.visibility = View.GONE
        }

        val firstUnread = base.sortedBy { it.sourceOrder }.firstOrNull { ch ->
            !(localChaptersMap[ch.id]?.isRead == true || ch.isRead)
        }
        binding.btnRead.isEnabled = base.isNotEmpty()
        binding.btnRead.text = when {
            base.isEmpty() -> getString(R.string.manga_start_reading)
            firstUnread != null && firstUnread.lastPageRead > 0 -> getString(R.string.manga_continue_reading, firstUnread.name)
            firstUnread != null -> getString(R.string.manga_start_reading)
            else -> getString(R.string.manga_reread)
        }

        adapter.submit(filtered, localChaptersMap, taskMap)
    }

    private fun openPrimaryChapter() {
        val base = currentChapterList().sortedBy { it.sourceOrder }
        val target = base.firstOrNull { !(localChaptersMap[it.id]?.isRead == true || it.isRead) }
            ?: base.firstOrNull()
            ?: return
        startActivity(ReaderActivity.createIntent(this, mangaId, mangaTitle, target.id))
    }

    private fun toggleInLibrary() {
        val d = detail ?: return
        lifecycleScope.launch {
            runCatching { container.suwayomiApi.setMangaInLibrary(d.id, !d.inLibrary) }
                .onSuccess { inLib ->
                    detail = d.copy(inLibrary = inLib)
                    binding.btnLibrary.text = getString(if (inLib) R.string.manga_in_library else R.string.manga_add_library)
                    binding.btnCategories.visibility = if (inLib) View.VISIBLE else View.GONE
                }
        }
    }

    private fun showCategoriesDialog() {
        val d = detail ?: return
        lifecycleScope.launch {
            val allCats = runCatching { container.suwayomiApi.categories() }.getOrNull()
                ?.filter { it.id != 0 }
                .orEmpty()
            if (allCats.isEmpty()) {
                Toast.makeText(this@MangaDetailActivity, "No hay categorías creadas", Toast.LENGTH_SHORT).show()
                return@launch
            }
            val currentIds = d.categories.nodes.map { it.id }.toSet()
            val names = allCats.map { it.name }.toTypedArray()
            val checked = BooleanArray(allCats.size) { allCats[it].id in currentIds }

            MaterialAlertDialogBuilder(this@MangaDetailActivity)
                .setTitle(R.string.manga_categories)
                .setMultiChoiceItems(names, checked) { _, which, isChecked -> checked[which] = isChecked }
                .setPositiveButton(R.string.action_save) { _, _ ->
                    val newIds = allCats.filterIndexed { idx, _ -> checked[idx] }.map { it.id }.toSet()
                    val addIds = (newIds - currentIds).toList()
                    val removeIds = (currentIds - newIds).toList()
                    lifecycleScope.launch {
                        runCatching { container.suwayomiApi.updateMangaCategories(d.id, addIds, removeIds) }
                            .onSuccess { fetchRemote(force = false, silent = true) }
                    }
                }
                .setNegativeButton(R.string.action_cancel, null)
                .show()
        }
    }

    private fun handleChapterDownloadClick(ch: Chapter) {
        val local = localChaptersMap[ch.id]
        val task = taskMap[ch.id]
        when {
            local != null -> {
                MaterialAlertDialogBuilder(this)
                    .setTitle(ch.name)
                    .setMessage("Descargado en .cbz (${FormatUtils.formatBytes(local.cbzSizeBytes)})")
                    .setPositiveButton("Leer") { _, _ ->
                        startActivity(ReaderActivity.createIntent(this, mangaId, mangaTitle, ch.id))
                    }
                    .setNegativeButton("Borrar local") { _, _ ->
                        lifecycleScope.launch { container.downloadManager.deleteLocalChapter(ch.id) }
                    }
                    .show()
            }
            task != null && (task.status == DownloadTaskEntity.STATUS_QUEUED || task.status == DownloadTaskEntity.STATUS_DOWNLOADING) -> {
                lifecycleScope.launch { container.downloadManager.cancelChapter(ch.id) }
            }
            else -> enqueueWithFolderCheck(listOf(ch))
        }
    }

    private fun showBulkDownloadMenu() {
        val options = arrayOf("Sin leer", "Siguientes 5 sin leer", "Siguientes 10 sin leer", "Todos", "Borrar descargas locales")
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.manga_download_menu)
            .setItems(options) { _, which ->
                val asc = currentChapterList().sortedBy { it.sourceOrder }
                val unread = asc.filter { !it.isRead }
                when (which) {
                    0 -> enqueueWithFolderCheck(unread)
                    1 -> enqueueWithFolderCheck(unread.take(5))
                    2 -> enqueueWithFolderCheck(unread.take(10))
                    3 -> enqueueWithFolderCheck(asc)
                    4 -> {
                        lifecycleScope.launch {
                            container.downloadManager.deleteLocalManga(mangaId)
                            Toast.makeText(this@MangaDetailActivity, "Descargas locales borradas", Toast.LENGTH_SHORT).show()
                        }
                    }
                }
            }
            .show()
    }

    private fun enqueueWithFolderCheck(chapters: List<Chapter>) {
        if (chapters.isEmpty()) {
            Toast.makeText(this, "No hay capítulos pendientes para descargar", Toast.LENGTH_SHORT).show()
            return
        }
        if (!container.safStorage.hasValidDownloadFolder()) {
            pendingDownloadChapters = chapters
            MaterialAlertDialogBuilder(this)
                .setTitle(R.string.downloads_prompt_title)
                .setMessage(R.string.downloads_prompt_message)
                .setPositiveButton(R.string.downloads_folder_pick) { _, _ ->
                    folderPickerLauncher.launch(null)
                }
                .setNegativeButton(R.string.action_cancel) { _, _ -> pendingDownloadChapters = null }
                .show()
            return
        }
        lifecycleScope.launch {
            container.downloadManager.enqueueChapters(
                mangaId = mangaId,
                mangaTitle = mangaTitle,
                mangaThumbnailUrl = detail?.thumbnailUrl ?: mangaThumbUrl,
                chapters = chapters,
            )
            Toast.makeText(this@MangaDetailActivity, "${chapters.size} capítulo(s) añadidos a la cola", Toast.LENGTH_SHORT).show()
        }
    }

    private fun showChapterOptions(ch: Chapter) {
        val isRead = localChaptersMap[ch.id]?.isRead == true || ch.isRead
        val items = arrayOf(
            if (isRead) "Marcar como no leído" else "Marcar como leído",
            "Marcar anteriores como leídos",
        )
        MaterialAlertDialogBuilder(this)
            .setTitle(ch.name)
            .setItems(items) { _, which ->
                lifecycleScope.launch {
                    if (which == 0) {
                        val targetRead = !isRead
                        container.db.localLibraryDao().setChapterRead(ch.id, targetRead)
                        runCatching {
                            container.suwayomiApi.updateChapters(
                                ids = listOf(ch.id),
                                isRead = targetRead,
                                lastPageRead = if (!targetRead) 0 else null,
                            )
                        }
                        fetchRemote(force = false, silent = true)
                    } else {
                        val prevIds = currentChapterList().filter { it.sourceOrder <= ch.sourceOrder }.map { it.id }
                        prevIds.forEach { container.db.localLibraryDao().setChapterRead(it, true) }
                        runCatching { container.suwayomiApi.updateChapters(ids = prevIds, isRead = true) }
                        fetchRemote(force = false, silent = true)
                    }
                }
            }
            .show()
    }

    private class ChapterAdapter(
        private val onClick: (Chapter) -> Unit,
        private val onLongClick: (Chapter) -> Unit,
        private val onDownloadAction: (Chapter) -> Unit,
    ) : RecyclerView.Adapter<ChapterAdapter.VH>() {

        private var items: List<Chapter> = emptyList()
        private var locals: Map<Int, LocalChapterEntity> = emptyMap()
        private var tasks: Map<Int, DownloadTaskEntity> = emptyMap()

        fun submit(list: List<Chapter>, localMap: Map<Int, LocalChapterEntity>, taskMap: Map<Int, DownloadTaskEntity>) {
            items = list
            locals = localMap
            tasks = taskMap
            notifyDataSetChanged()
        }

        fun notifyState(localMap: Map<Int, LocalChapterEntity>, taskMap: Map<Int, DownloadTaskEntity>) {
            locals = localMap
            tasks = taskMap
            notifyDataSetChanged()
        }

        override fun getItemCount(): Int = items.size

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH =
            VH(ItemChapterRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun onBindViewHolder(holder: VH, position: Int) {
            val ch = items[position]
            val local = locals[ch.id]
            val task = tasks[ch.id]
            val isRead = local?.isRead == true || ch.isRead
            val ctx = holder.itemView.context

            holder.binding.chapterName.text = ch.name
            holder.binding.chapterName.setTextColor(ctx.getColor(if (isRead) R.color.text_muted else R.color.text_primary))

            val metaParts = buildList {
                ch.uploadDate?.toLongOrNull()?.let { if (it > 0) add(FormatUtils.formatUploadDateMs(it)) }
                ch.scanlator?.takeIf { it.isNotBlank() }?.let(::add)
                val lastPg = maxOf(ch.lastPageRead, local?.lastPageRead ?: 0)
                if (!isRead && lastPg > 0) add("Pág. ${lastPg + 1}")
                if (local != null) add("CBZ · ${FormatUtils.formatBytes(local.cbzSizeBytes)}")
            }
            holder.binding.chapterMeta.text = metaParts.joinToString(" · ")

            when {
                task != null && (task.status == DownloadTaskEntity.STATUS_DOWNLOADING || task.status == DownloadTaskEntity.STATUS_QUEUED) -> {
                    holder.binding.downloadProgress.visibility = View.VISIBLE
                    holder.binding.btnDownloadAction.setImageResource(R.drawable.ic_close)
                    holder.binding.btnDownloadAction.setColorFilter(ctx.getColor(R.color.text_secondary))
                }
                task != null && task.status == DownloadTaskEntity.STATUS_FAILED -> {
                    holder.binding.downloadProgress.visibility = View.GONE
                    holder.binding.btnDownloadAction.setImageResource(R.drawable.ic_error)
                    holder.binding.btnDownloadAction.setColorFilter(ctx.getColor(R.color.danger))
                }
                local != null -> {
                    holder.binding.downloadProgress.visibility = View.GONE
                    holder.binding.btnDownloadAction.setImageResource(R.drawable.ic_check)
                    holder.binding.btnDownloadAction.setColorFilter(ctx.getColor(R.color.success))
                }
                else -> {
                    holder.binding.downloadProgress.visibility = View.GONE
                    holder.binding.btnDownloadAction.setImageResource(R.drawable.ic_download)
                    holder.binding.btnDownloadAction.setColorFilter(ctx.getColor(R.color.text_secondary))
                }
            }

            holder.binding.root.setOnClickListener { onClick(ch) }
            holder.binding.root.setOnLongClickListener {
                onLongClick(ch)
                true
            }
            holder.binding.btnDownloadAction.setOnClickListener { onDownloadAction(ch) }
        }

        class VH(val binding: ItemChapterRowBinding) : RecyclerView.ViewHolder(binding.root)
    }

    companion object {
        private const val EXTRA_MANGA_ID = "manga_id"
        private const val EXTRA_TITLE = "title"
        private const val EXTRA_THUMB_URL = "thumb_url"

        fun createIntent(context: Context, mangaId: Int, title: String, thumbUrl: String? = null): Intent =
            Intent(context, MangaDetailActivity::class.java).apply {
                putExtra(EXTRA_MANGA_ID, mangaId)
                putExtra(EXTRA_TITLE, title)
                putExtra(EXTRA_THUMB_URL, thumbUrl)
            }
    }
}
