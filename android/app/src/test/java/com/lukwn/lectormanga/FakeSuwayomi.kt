package com.lukwn.lectormanga

import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import okio.Buffer

/** In-memory Suwayomi with just the GraphQL operations the tests need. */
class FakeSuwayomi {
    class FakeChapter(
        val id: Int,
        val mangaId: Int,
        val name: String,
        var lastPageRead: Int = 0,
        var isRead: Boolean = false,
        var lastReadAtSeconds: Long = 0L,
        val fetchedAtSeconds: Long = 0L,
        var isBookmarked: Boolean = false,
        @Volatile var isDownloaded: Boolean = false,
        val number: Double? = null,
        val scanlator: String? = null,
        var pageCount: Int = -1,
    )

    /** The patches of `UpdateChapters`, with the ids they were for. */
    val chapterPatches = CopyOnWriteArrayList<Pair<List<Int>, JsonObject>>()

    class FakeDownload(@Volatile var state: String = "QUEUED", @Volatile var progress: Double = 0.0)

    /** The server's queue of downloads, by chapter id. */
    val serverQueue = java.util.concurrent.ConcurrentHashMap<Int, FakeDownload>()

    /** The request to download answers with an error, having queued the chapters or not. */
    @Volatile
    var enqueueTimesOut = false

    @Volatile
    var enqueueFails = false

    val mangas = LinkedHashMap<Int, String>()
    val unreadCounts = HashMap<Int, Int>()
    /** Names of the categories by id, and the category of each manga that has one. */
    val categories = LinkedHashMap<Int, String>()
    val mangaCategories = java.util.concurrent.ConcurrentHashMap<Int, Int>()
    val chapters = LinkedHashMap<Int, FakeChapter>()
    val inLibraryAt = LinkedHashMap<Int, Long>()
    val globalMetas = LinkedHashMap<String, String>()
    val mangaMetas = java.util.concurrent.ConcurrentHashMap<Int, Map<String, String>>()
    val operations = CopyOnWriteArrayList<String>()
    /** Source cover of each manga; its bytes are the path itself. */
    val thumbnails = java.util.concurrent.ConcurrentHashMap<Int, String>()

    val statuses = java.util.concurrent.ConcurrentHashMap<Int, String>()
    val authors = java.util.concurrent.ConcurrentHashMap<Int, String>()
    /** Chapter id of the first unread one and of the last one finished, by manga. */
    val firstUnread = java.util.concurrent.ConcurrentHashMap<Int, Int>()
    val latestRead = java.util.concurrent.ConcurrentHashMap<Int, Int>()
    /** Chapter id of the last one opened, by manga. */
    val lastRead = java.util.concurrent.ConcurrentHashMap<Int, Int>()
    /** When the latest chapter of a manga was published, in milliseconds. */
    val latestUploaded = java.util.concurrent.ConcurrentHashMap<Int, Long>()

    /** What the account excludes from looking for new chapters. */
    @Volatile
    var excludeUnreadChapters = false

    @Volatile
    var excludeNotStarted = false

    @Volatile
    var failUserSettings = false

    /** Own covers uploaded to the service, by id. */
    val covers = java.util.concurrent.ConcurrentHashMap<String, ByteArray>()
    /** What uploading or reading a cover answers with instead. */
    @Volatile
    var coverStatus: Int? = null
    /** Covers are not answered until it is open. */
    @Volatile
    var coverGate: java.util.concurrent.CountDownLatch? = null
    /** The `volumes` array of the service, and what it answers with instead. */
    @Volatile
    var volumes = "[]"
    @Volatile
    var volumesStatus: Int? = null
    /** What any volume cover is, and what asking for its original answers with instead. */
    @Volatile
    var volumeImage: ByteArray? = null
    @Volatile
    var volumeOriginalStatus: Int? = null

    /** What signing in hands out, and the password it expects; any one when null. */
    @Volatile
    var accessToken = "access"

    @Volatile
    var password: String? = null

    /** Name and language of the installed sources, besides the local one. */
    val sources = CopyOnWriteArrayList<Pair<String, String>>()
    val searchedSources = CopyOnWriteArrayList<String>()

    /** Titles each source finds, by source id. */
    val searchResults: MutableMap<String, List<String>> = java.util.concurrent.ConcurrentHashMap()
    /** Titles of the popular catalogue, by source id. */
    val popularResults: MutableMap<String, List<String>> = java.util.concurrent.ConcurrentHashMap()

    /** Called with source id and type before a source answers: it may make it wait. */
    @Volatile
    var onSearch: (String, String) -> Unit = { _, _ -> }

    val notInLibrary = java.util.concurrent.ConcurrentHashMap.newKeySet<Int>()

    @Volatile
    var failReadings = false

    @Volatile
    var failMetas = false

    private val resultIds = java.util.concurrent.atomic.AtomicInteger(1000)

    /** Called with the chapter id each time a page image is requested. */
    var onPageRequest: (Int) -> Unit = {}

    @Volatile
    var down = false

    /** What a page answers with; a few meaningless bytes unless a test needs a real picture. */
    @Volatile
    var pageImage: ByteArray? = null

    /** Pages, as "chapter/index", that the server fails to send. */
    val brokenPages = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()
    /** Pages the server does not answer until the latch is released. */
    val heldPages = java.util.concurrent.ConcurrentHashMap<String, java.util.concurrent.CountDownLatch>()
    /** Pictures of their own, by "chapter/index". */
    val pageImages = java.util.concurrent.ConcurrentHashMap<String, ByteArray>()
    /** Pages that have been asked for, as "chapter/index". */
    val pageRequests = CopyOnWriteArrayList<String>()

    class FakeClip(val id: String, val fields: JsonObject, val image: String, @Volatile var deleted: Boolean = false)

    /** The clippings service, which lives on the same server. */
    val clips = java.util.concurrent.ConcurrentHashMap<String, FakeClip>()
    val clipRequests = CopyOnWriteArrayList<String>()

    /** An upload is saved, but its answer never arrives. */
    enum class ClipFailure { SAVE_THEN_500, SAVE_THEN_DISCONNECT }

    @Volatile
    var clipFailure: ClipFailure? = null

    private val server = MockWebServer()
    val url: String get() = server.url("/").toString().trimEnd('/')

    fun start() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse = respond(request)
        }
        server.start()
    }

    fun stop() = server.shutdown()

    private fun respond(request: RecordedRequest): MockResponse {
        if (down) return MockResponse().setResponseCode(503)
        val path = request.path.orEmpty()
        if (path.startsWith("/page/")) {
            val page = path.removePrefix("/page/")
            pageRequests += page
            onPageRequest(path.split('/')[2].toInt())
            heldPages[page]?.await(20, java.util.concurrent.TimeUnit.SECONDS)
            if (page in brokenPages) return MockResponse().setResponseCode(500)
            return MockResponse().setBody(Buffer().write(pageImages[page] ?: pageImage ?: ByteArray(64) { 7 }))
        }
        if (path.startsWith("/thumb/")) return MockResponse().setBody(path)
        if (path.startsWith("/api/clips")) return respondClips(request, path.removePrefix("/api/clips"))
        if (path != "/api/graphql") return MockResponse().setResponseCode(404)

        val body = Json.parseToJsonElement(request.body.readUtf8()).jsonObject
        val vars = body["variables"]?.jsonObject ?: JsonObject(emptyMap())
        val operation = Regex("""(?:query|mutation)\s+(\w+)""").find(body.getValue("query").jsonPrimitive.content)!!.groupValues[1]
        operations += operation
        val data: JsonObject = when (operation) {
            "AboutServer" -> buildJsonObject {
                put("aboutServer", buildJsonObject { put("name", "Suwayomi-Server"); put("version", "v2") })
            }
            "Login" -> {
                val expected = password
                if (expected != null && vars.getValue("password").jsonPrimitive.content != expected) {
                    return errorResponse("Incorrect username or password")
                }
                buildJsonObject {
                    put("login", buildJsonObject { put("accessToken", accessToken); put("refreshToken", "refresh") })
                }
            }
            "SetPassword" -> {
                if (vars.getValue("oldPassword").jsonPrimitive.content != password) {
                    return errorResponse("Exception while fetching data (/setPassword) : The old password is incorrect")
                }
                password = vars.getValue("newPassword").jsonPrimitive.content
                buildJsonObject { put("setPassword", buildJsonObject { put("clientMutationId", JsonNull) }) }
            }
            "ChangePassword" -> {
                password = vars.getValue("password").jsonPrimitive.content
                buildJsonObject {
                    put("setSettings", buildJsonObject { put("settings", buildJsonObject { put("authUsername", "me") }) })
                }
            }
            "ChaptersByIds" -> {
                val ids = vars.getValue("ids").jsonArray.map { it.jsonPrimitive.int }
                nodes("chapters", ids.mapNotNull { chapters[it] }.map(::chapterJson))
            }
            "UnreadChapters" -> {
                val ids = vars.getValue("mangaIds").jsonArray.map { it.jsonPrimitive.int }
                nodes("chapters", chapters.values.filter { it.mangaId in ids && !it.isRead }.map(::chapterJson))
            }
            "MangaChapters" -> {
                val mangaId = vars.getValue("mangaId").jsonPrimitive.int
                nodes("chapters", chapters.values.filter { it.mangaId == mangaId }.map(::chapterJson))
            }
            "Manga" -> buildJsonObject { put("manga", mangaJson(vars.getValue("id").jsonPrimitive.int)) }
            "Categories" -> nodes(
                "categories",
                categories.map { (id, name) -> buildJsonObject { put("id", id); put("name", name) } },
            )
            "LibraryMangas" -> nodes("mangas", mangas.keys.map(::mangaJson))
            "DownloadStatus" -> buildJsonObject { put("downloadStatus", downloadStatusJson()) }
            "EnqueueChapterDownloads" -> {
                if (!enqueueFails) ids(vars).forEach { serverQueue[it] = FakeDownload() }
                if (enqueueFails || enqueueTimesOut) return errorResponse("Timed out waiting for the download queue")
                buildJsonObject {
                    put("enqueueChapterDownloads", buildJsonObject { put("downloadStatus", downloadStatusJson()) })
                }
            }
            "DequeueChapterDownloads" -> {
                ids(vars).forEach { serverQueue.remove(it) }
                buildJsonObject {
                    put("dequeueChapterDownloads", buildJsonObject { put("downloadStatus", downloadStatusJson()) })
                }
            }
            "FetchChapterPages" -> {
                val chapter = chapters.getValue(vars.getValue("chapterId").jsonPrimitive.int)
                chapter.pageCount = 4
                buildJsonObject {
                    put(
                        "fetchChapterPages",
                        buildJsonObject {
                            put("pages", buildJsonArray { repeat(4) { add(JsonPrimitive("/page/${chapter.id}/$it")) } })
                            put("chapter", chapterJson(chapter))
                        },
                    )
                }
            }
            "UpdateChapterProgress" -> {
                val chapter = chapters.getValue(vars.getValue("id").jsonPrimitive.int)
                vars["lastPageRead"]?.takeIf { it !is JsonNull }?.let {
                    chapter.lastPageRead = it.jsonPrimitive.int
                    chapter.lastReadAtSeconds = System.currentTimeMillis() / 1000L
                }
                vars["isRead"]?.takeIf { it !is JsonNull }?.let { chapter.isRead = it.jsonPrimitive.boolean }
                buildJsonObject { put("updateChapter", buildJsonObject { put("chapter", chapterJson(chapter)) }) }
            }
            "NewChapters" -> {
                val since = vars.getValue("since").jsonPrimitive.content.toLong()
                val found = chapters.values
                    .filter { !it.isRead && it.fetchedAtSeconds > since }
                    .sortedByDescending { it.fetchedAtSeconds }
                    .take(vars.getValue("first").jsonPrimitive.int)
                nodes("chapters", found.map(::chapterWithMangaJson))
            }
            "History" -> nodes(
                "chapters",
                chapters.values.filter { it.lastReadAtSeconds > 0 }
                    .sortedByDescending { it.lastReadAtSeconds }
                    .drop(vars.getValue("offset").jsonPrimitive.int)
                    .take(vars.getValue("first").jsonPrimitive.int)
                    .map(::chapterWithMangaJson),
            )
            "ReadingsBetween" -> {
                if (failReadings) return MockResponse().setResponseCode(500)
                val from = vars.getValue("from").jsonPrimitive.content.toLong()
                val to = vars.getValue("to").jsonPrimitive.content.toLong()
                nodes(
                    "chapters",
                    chapters.values.filter { it.lastReadAtSeconds >= from && it.lastReadAtSeconds < to }
                        .sortedBy { it.lastReadAtSeconds }
                        .map(::chapterWithMangaJson),
                )
            }
            "Sources" -> nodes(
                "sources",
                listOf(sourceJson("0", "Local source", "localsourcelang")) +
                    sources.map { (name, lang) -> sourceJson("$name-$lang", name, lang) },
            )
            "FetchSourceManga" -> {
                val source = vars.getValue("source").jsonPrimitive.content
                searchedSources += source
                val type = vars.getValue("type").jsonPrimitive.content
                onSearch(source, type)
                val results = if (type == "POPULAR") popularResults else searchResults
                val found = results[source].orEmpty().map { title ->
                    buildJsonObject {
                        put("id", resultIds.incrementAndGet())
                        put("title", title)
                    }
                }
                buildJsonObject {
                    put(
                        "fetchSourceManga",
                        buildJsonObject { put("hasNextPage", false); put("mangas", JsonArray(found)) },
                    )
                }
            }
            "Bookmarks" -> nodes("chapters", chapters.values.filter { it.isBookmarked }.map(::bookmarkJson))
            "UpdateChapters" -> {
                val patch = vars.getValue("patch").jsonObject
                val changed = ids(vars).map { chapters.getValue(it) }
                chapterPatches += changed.map { it.id } to patch
                changed.forEach { chapter ->
                    patch["isBookmarked"]?.let { chapter.isBookmarked = it.jsonPrimitive.boolean }
                    patch["isRead"]?.let { chapter.isRead = it.jsonPrimitive.boolean }
                }
                buildJsonObject {
                    put("updateChapters", buildJsonObject { put("chapters", JsonArray(changed.map(::chapterJson))) })
                }
            }
            "TrackProgress" -> buildJsonObject { put("trackProgress", JsonNull) }
            "GlobalMetas" -> {
                val prefix = vars.getValue("prefix").jsonPrimitive.content
                nodes("metas", globalMetas.filterKeys { it.startsWith(prefix) }.map { metaJson(it.key, it.value) })
            }
            "SetGlobalMeta" -> {
                globalMetas[vars.getValue("key").jsonPrimitive.content] = vars.getValue("value").jsonPrimitive.content
                buildJsonObject { put("setGlobalMeta", JsonNull) }
            }
            "DeleteGlobalMeta" -> {
                globalMetas.remove(vars.getValue("key").jsonPrimitive.content)
                buildJsonObject { put("deleteGlobalMeta", JsonNull) }
            }
            "UserUpdateSettings" -> buildJsonObject { put("userSettings", userSettingsJson()) }
            "SetUserUpdateSettings" -> {
                if (failUserSettings) return errorResponse("Settings are locked")
                excludeUnreadChapters = false
                excludeNotStarted = false
                buildJsonObject {
                    put("setUserSettings", buildJsonObject { put("userSettings", userSettingsJson()) })
                }
            }
            "SearchSeriesWithUnread" -> {
                if (failUserSettings) return errorResponse("Settings are locked")
                excludeUnreadChapters = false
                buildJsonObject {
                    put("setUserSettings", buildJsonObject { put("userSettings", userSettingsJson()) })
                }
            }
            "SetMangaMetas" -> {
                if (failMetas) return errorResponse("Cannot save")
                for (item in vars.getValue("items").jsonArray.map { it.jsonObject }) {
                    val metas = item.getValue("metas").jsonArray.map { it.jsonObject }.associate {
                        it.getValue("key").jsonPrimitive.content to it.getValue("value").jsonPrimitive.content
                    }
                    item.getValue("mangaIds").jsonArray.forEach { mangaMetas.merge(it.jsonPrimitive.int, metas) { old, new -> old + new } }
                }
                buildJsonObject { put("setMangaMetas", JsonNull) }
            }
            else -> error("Unexpected operation $operation")
        }
        return MockResponse().setBody(buildJsonObject { put("data", data) }.toString())
    }

    /** A title of «rejected» is refused for good. */
    private fun respondClips(request: RecordedRequest, path: String): MockResponse {
        clipRequests += "${request.method} $path"
        if (path.startsWith("/covers")) return respondCovers(request, path.removePrefix("/covers"))
        if (path.startsWith("/volumes?")) {
            return volumesStatus?.let { MockResponse().setResponseCode(it) }
                ?: MockResponse().setBody("""{"volumes":$volumes}""")
        }
        if (path.startsWith("/volumes/")) {
            if ("size=" !in path) volumeOriginalStatus?.let { return MockResponse().setResponseCode(it) }
            val image = volumeImage ?: return MockResponse().setResponseCode(404)
            return MockResponse().setBody(Buffer().write(image))
        }
        if (path == "") {
            if (request.method == "GET") {
                val alive = clips.values.filter { !it.deleted }.map(::clipJson)
                return MockResponse().setBody(buildJsonObject { put("clips", JsonArray(alive)) }.toString())
            }
            val body = Json.parseToJsonElement(request.body.readUtf8()).jsonObject
            if (body.getValue("mangaTitle").jsonPrimitive.content == "rejected") return MockResponse().setResponseCode(400)
            val id = body.getValue("id").jsonPrimitive.content
            val existing = clips[id]
            val clip = existing ?: FakeClip(
                id,
                JsonObject(body - "id" - "image"),
                body.getValue("image").jsonPrimitive.content,
            ).also { clips[id] = it }
            return when (clipFailure) {
                ClipFailure.SAVE_THEN_500 -> MockResponse().setResponseCode(500)
                ClipFailure.SAVE_THEN_DISCONNECT -> MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST)
                null -> MockResponse().setResponseCode(if (existing == null) 201 else 200)
                    .setBody(clipJson(clip).toString())
            }
        }
        val clip = clips[path.split('/')[1]] ?: return MockResponse().setResponseCode(404)
        if (request.method == "GET" && path.endsWith("/image")) {
            if (clip.deleted) return MockResponse().setResponseCode(404)
            return MockResponse().setBody(Buffer().write(java.util.Base64.getDecoder().decode(clip.image)))
        }
        return if (path.endsWith("/restore")) {
            clip.deleted = false
            MockResponse().setBody(clipJson(clip).toString())
        } else {
            clip.deleted = true
            MockResponse().setResponseCode(204)
        }
    }

    private fun respondCovers(request: RecordedRequest, path: String): MockResponse {
        coverGate?.await(15, java.util.concurrent.TimeUnit.SECONDS)
        coverStatus?.let { return MockResponse().setResponseCode(it) }
        if (request.method == "GET") {
            val image = covers[path.removePrefix("/")] ?: return MockResponse().setResponseCode(404)
            return MockResponse().setBody(Buffer().write(image))
        }
        val body = Json.parseToJsonElement(request.body.readUtf8()).jsonObject
        val id = body.getValue("id").jsonPrimitive.content
        val existing = covers.putIfAbsent(id, java.util.Base64.getDecoder().decode(body.getValue("image").jsonPrimitive.content))
        return MockResponse().setResponseCode(if (existing == null) 201 else 200)
            .setBody("""{"id":"$id","imageUrl":"/api/clips/covers/$id"}""")
    }

    private fun clipJson(clip: FakeClip) = JsonObject(
        clip.fields + mapOf(
            "id" to JsonPrimitive(clip.id),
            "createdAt" to JsonPrimitive(1_700_000_000_000),
            "imageUrl" to JsonPrimitive("/api/clips/${clip.id}/image"),
        ),
    )

    private fun ids(vars: JsonObject) = vars.getValue("ids").jsonArray.map { it.jsonPrimitive.int }

    private fun errorResponse(message: String) = MockResponse().setBody(
        buildJsonObject { put("errors", buildJsonArray { add(buildJsonObject { put("message", message) }) }) }.toString(),
    )

    private fun downloadStatusJson() = buildJsonObject {
        put(
            "queue",
            buildJsonArray {
                serverQueue.entries.sortedBy { it.key }.forEach { (id, download) ->
                    add(
                        buildJsonObject {
                            put("state", download.state)
                            put("progress", download.progress)
                            put(
                                "chapter",
                                buildJsonObject {
                                    put("id", id)
                                    put("mangaId", chapters.getValue(id).mangaId)
                                },
                            )
                        },
                    )
                }
            },
        )
    }

    private fun userSettingsJson() = buildJsonObject {
        put("excludeUnreadChapters", excludeUnreadChapters)
        put("excludeNotStarted", excludeNotStarted)
    }

    private fun nodes(field: String, items: List<JsonElement>) = buildJsonObject {
        put(field, buildJsonObject { put("nodes", JsonArray(items)) })
    }

    private fun mangaJson(id: Int) = buildJsonObject {
        put("id", id)
        put("title", mangas.getValue(id))
        mangaCategories[id]?.let {
            put("categories", buildJsonObject { put("nodes", buildJsonArray { add(buildJsonObject { put("id", it) }) }) })
        }
        statuses[id]?.let { put("status", it) }
        authors[id]?.let { put("author", it) }
        firstUnread[id]?.let { chapter ->
            put(
                "firstUnreadChapter",
                buildJsonObject {
                    put("id", chapter)
                    put("fetchedAt", (chapters[chapter]?.fetchedAtSeconds ?: 0L).toString())
                },
            )
        }
        lastRead[id]?.let { chapter ->
            put(
                "lastReadChapter",
                buildJsonObject {
                    put("id", chapter)
                    put("lastReadAt", (chapters[chapter]?.lastReadAtSeconds ?: 0L).toString())
                    chapters[chapter]?.scanlator?.let { put("scanlator", it) }
                },
            )
        }
        latestRead[id]?.let { chapter ->
            put(
                "latestReadChapter",
                buildJsonObject {
                    put("id", chapter)
                    put("sourceOrder", chapter)
                    chapters[chapter]?.number?.let { put("chapterNumber", it) }
                },
            )
        }
        unreadCounts[id]?.let { put("unreadCount", it) }
        latestUploaded[id]?.let {
            put("latestUploadedChapter", buildJsonObject { put("id", 0); put("uploadDate", it.toString()) })
        }
        thumbnails[id]?.let { put("thumbnailUrl", it) }
        // Fresh: the page does not need to ask the source for anything.
        put("initialized", true)
        put("chaptersLastFetchedAt", (System.currentTimeMillis() / 1000L).toString())
        put("inLibrary", id !in notInLibrary)
        put("inLibraryAt", (inLibraryAt[id] ?: 0L).toString())
        put("meta", JsonArray(mangaMetas[id].orEmpty().map { metaJson(it.key, it.value) }))
    }

    private fun sourceJson(id: String, name: String, lang: String) = buildJsonObject {
        put("id", id)
        put("name", name)
        put("displayName", "$name ($lang)")
        put("lang", lang)
        put("iconUrl", "/icon/$name")
        put("supportsLatest", true)
        put("isConfigurable", false)
        put("contentWarning", "SAFE")
    }

    private fun metaJson(key: String, value: String) = buildJsonObject {
        put("key", key)
        put("value", value)
    }

    private fun chapterWithMangaJson(ch: FakeChapter) = buildJsonObject {
        put("id", ch.id)
        put("name", ch.name)
        put("fetchedAt", ch.fetchedAtSeconds.toString())
        put("lastReadAt", ch.lastReadAtSeconds.toString())
        put("manga", mangaJson(ch.mangaId))
    }

    private fun bookmarkJson(ch: FakeChapter) = buildJsonObject {
        put("id", ch.id)
        put("name", ch.name)
        put("chapterNumber", ch.id.toDouble())
        put("isRead", ch.isRead)
        put("isBookmarked", ch.isBookmarked)
        put("lastPageRead", ch.lastPageRead)
        put("lastReadAt", ch.lastReadAtSeconds.toString())
        put("manga", mangaJson(ch.mangaId))
    }

    private fun chapterJson(ch: FakeChapter) = buildJsonObject {
        put("id", ch.id)
        put("mangaId", ch.mangaId)
        put("name", ch.name)
        put("sourceOrder", ch.id)
        ch.number?.let { put("chapterNumber", it) }
        ch.scanlator?.let { put("scanlator", it) }
        put("lastPageRead", ch.lastPageRead)
        put("isRead", ch.isRead)
        put("isDownloaded", ch.isDownloaded)
        put("lastReadAt", ch.lastReadAtSeconds.toString())
        put("fetchedAt", ch.fetchedAtSeconds.toString())
        put("pageCount", ch.pageCount)
    }
}
