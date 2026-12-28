package com.lukwn.lectormanga.data.clips

import com.lukwn.lectormanga.data.prefs.AppPrefs
import java.io.File
import java.io.FileNotFoundException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json

/**
 * Single entry point for clippings. A new one is written to disk first (`clips/pending`) and only
 * removed from there once the server confirms it has it. `clips/list.json` is the last list the
 * server gave, to see it offline.
 */
class ClipRepository(
    filesDir: File,
    private val api: ClipsApi,
    private val prefs: AppPrefs,
    private val scope: CoroutineScope,
    private val scheduleSync: () -> Unit,
) {
    private val root = File(filesDir, "clips")
    private val pendingDir = File(root, "pending")
    private val listFile = File(root, "list.json")
    private val json = Json { ignoreUnknownKeys = true }

    /** Held while talking to the server, so that nothing crosses a change of account. */
    private val mutex = Mutex()

    /** Apart from [mutex]: saving must not wait for an upload. */
    private val writing = Mutex()

    /** Returns once it is on disk; the upload carries on by itself. */
    suspend fun save(draft: ClipDraft) {
        val clip = Clip(
            id = UUID.randomUUID().toString(),
            mangaId = draft.mangaId,
            mangaTitle = draft.mangaTitle,
            chapterId = draft.chapterId,
            chapterName = draft.chapterName,
            page = draft.page,
            pageCount = draft.pageCount,
            area = draft.area,
            width = draft.width,
            height = draft.height,
            createdAt = System.currentTimeMillis(),
        )
        withContext(Dispatchers.IO) {
            writing.withLock {
                pendingDir.mkdirs()
                // The image first: a json file must never point to a missing image.
                writeAtomic(imageFile(clip.id), draft.image)
                writeAtomic(jsonFile(clip.id), json.encodeToString(Clip.serializer(), clip).toByteArray())
            }
        }
        send()
    }

    /** Without the network: what is waiting and the last known list, newest first. */
    suspend fun cached(): List<Clip> = withContext(Dispatchers.IO) {
        // Pending first: one uploaded in between shows up in the list read after.
        val pending = pending()
        val known = known()
        val ids = known.mapTo(HashSet()) { it.id }
        (known + pending.filter { it.id !in ids }).sortedByDescending { it.createdAt }
    }

    /** Sends what is waiting and asks for the list. Throws if the server does not give it. */
    suspend fun refresh(): List<Clip> {
        if (prefs.offlineMode) return cached()
        if (uploadPending()) scheduleSync()
        withContext(Dispatchers.IO) {
            mutex.withLock {
                val listed = api.list()
                val clips = listed.filter { clip ->
                    val removed = removedFile(clip.id)
                    when {
                        // Removed while waiting, but its upload had arrived and the answer had not.
                        removed.exists() -> {
                            api.delete(clip.id)
                            removed.delete()
                            imageFile(clip.id).delete()
                            false
                        }
                        else -> {
                            if (jsonFile(clip.id).delete()) imageFile(clip.id).delete()
                            true
                        }
                    }
                }
                writeKnown(clips)
            }
        }
        return cached()
    }

    /**
     * Writes the image of [clip] into [dest], as it is stored. Without [mutex]: a download must not
     * hold back the rest.
     */
    suspend fun copyImage(clip: Clip, dest: File) = withContext(Dispatchers.IO) {
        try {
            imageFile(clip.id).inputStream().use { image -> dest.outputStream().use { image.copyTo(it) } }
        } catch (_: FileNotFoundException) {
            // Not waiting here (any more): it is on the server.
            api.download(clip.id, dest)
        }
    }

    suspend fun remove(clip: Clip) = withContext(Dispatchers.IO) {
        mutex.withLock {
            val pending = jsonFile(clip.id)
            if (pending.exists()) {
                // Kept aside, to undo it.
                move(pending, removedFile(clip.id))
            } else {
                api.delete(clip.id)
                writeKnown(known().filter { it.id != clip.id })
            }
        }
    }

    suspend fun restore(clip: Clip) = withContext(Dispatchers.IO) {
        mutex.withLock {
            val removed = removedFile(clip.id)
            when {
                removed.exists() -> move(removed, jsonFile(clip.id))
                !jsonFile(clip.id).exists() -> {
                    val restored = api.restore(clip.id)
                    writeKnown(known().filter { it.id != restored.id } + restored)
                }
            }
        }
        send()
    }

    /** Cleans up what a previous session left behind and sends what is waiting. */
    suspend fun resume() {
        withContext(Dispatchers.IO) {
            mutex.withLock {
                writing.withLock {
                    root.listFiles()?.filter { it.name.endsWith(".tmp") }?.forEach { it.delete() }
                    val files = pendingDir.listFiles().orEmpty()
                    files.filter { it.extension == "tmp" || it.extension == "removed" }.forEach { it.delete() }
                    files.filter { it.extension == "img" && !jsonFile(it.nameWithoutExtension).exists() }
                        .forEach { it.delete() }
                }
            }
        }
        if (uploadPending()) scheduleSync()
    }

    /**
     * Sends what is waiting, oldest first. True if something is left that is worth trying again;
     * what the server rejects for good stays, and is only tried again on the next call.
     */
    suspend fun uploadPending(): Boolean = withContext(Dispatchers.IO) {
        mutex.withLock {
            val waiting = pending().sortedBy { it.createdAt }
            if (prefs.offlineMode) return@withLock waiting.isNotEmpty()
            for (clip in waiting) {
                try {
                    val saved = api.create(clip.id, clip, imageFile(clip.id).readBytes())
                    writeKnown(known().filter { it.id != saved.id } + saved)
                    jsonFile(clip.id).delete()
                    imageFile(clip.id).delete()
                } catch (ce: CancellationException) {
                    throw ce
                } catch (e: ClipsException) {
                    if (e.code !in PERMANENT) return@withLock true
                } catch (_: Exception) {
                    return@withLock true
                }
            }
            false
        }
    }

    /** Drops everything of the signed-in account, so that nothing of it is sent to another one. */
    suspend fun forgetAccount() = withContext(Dispatchers.IO) {
        mutex.withLock {
            writing.withLock { root.deleteRecursively() }
        }
    }

    private fun send() {
        scope.launch {
            if (uploadPending()) scheduleSync()
        }
    }

    private fun jsonFile(id: String) = File(pendingDir, "$id.json")
    private fun imageFile(id: String) = File(pendingDir, "$id.img")
    private fun removedFile(id: String) = File(pendingDir, "$id.removed")

    private fun pending(): List<Clip> = pendingDir.listFiles().orEmpty()
        .filter { it.extension == "json" }
        .mapNotNull { file ->
            val image = imageFile(file.nameWithoutExtension)
            runCatching { json.decodeFromString(Clip.serializer(), file.readText()) }.getOrNull()
                ?.takeIf { image.exists() }
                ?.copy(pendingFile = image)
        }

    private fun known(): List<Clip> =
        runCatching { json.decodeFromString(ListSerializer(Clip.serializer()), listFile.readText()) }
            .getOrDefault(emptyList())

    private fun writeKnown(clips: List<Clip>) {
        root.mkdirs()
        writeAtomic(listFile, json.encodeToString(ListSerializer(Clip.serializer()), clips).toByteArray())
    }

    /** Readers see either the old file or the new one, never a half written one. */
    private fun writeAtomic(target: File, bytes: ByteArray) {
        val temporary = File(target.path + ".tmp")
        temporary.outputStream().use {
            it.write(bytes)
            it.fd.sync()
        }
        move(temporary, target)
    }

    private fun move(from: File, to: File) {
        Files.move(from.toPath(), to.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
    }

    private companion object {
        /** Answers that sending the same again would not change. */
        val PERMANENT = setOf(400, 413, 415, 507)
    }
}
