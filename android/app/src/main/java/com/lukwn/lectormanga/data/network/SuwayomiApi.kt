package com.lukwn.lectormanga.data.network

import com.lukwn.lectormanga.data.prefs.AppPrefs
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

class SuwayomiApi(
    private val prefs: AppPrefs,
    private val client: SuwayomiGraphQlClient,
) {
    fun resolveUrl(pathOrUrl: String?): String? {
        if (pathOrUrl.isNullOrBlank()) return null
        if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) return pathOrUrl
        return "${prefs.serverUrl}${if (pathOrUrl.startsWith("/")) "" else "/"}$pathOrUrl"
    }

    suspend fun aboutServer(baseUrlOverride: String? = null): AboutServer {
        @Serializable
        data class Resp(val aboutServer: AboutServer)
        return client.execute(
            query = "query AboutServer { aboutServer { name version buildType } }",
            deserializer = Resp.serializer(),
            authenticated = false,
            baseUrlOverride = baseUrlOverride,
        ).aboutServer
    }

    /**
     * Fails unless there is a Suwayomi at [baseUrl]. A mistyped address can belong to someone
     * else, so this runs before any password is sent.
     */
    private suspend fun requireSuwayomi(baseUrl: String) {
        val name = try {
            aboutServer(baseUrlOverride = baseUrl).name
        } catch (e: GraphQlException) {
            val code = e.httpCode
            // Our own server while it restarts (Caddy answers 502), or its rate limit.
            if (code != null && code >= 500) {
                throw GraphQlException("El servidor no está disponible (HTTP $code). Vuelve a probar en unos minutos.", httpCode = code)
            }
            if (code == 429) throw e
            null
        } catch (_: SerializationException) {
            null
        }
        if (name?.contains("suwayomi", ignoreCase = true) != true) {
            val host = baseUrl.toHttpUrlOrNull()?.host ?: baseUrl
            throw GraphQlException("«$host» no es un servidor de Mangastuff. Revisa la URL: no se ha enviado tu contraseña.")
        }
    }

    /** Checks the server first: the password only leaves the device if it is a Suwayomi. */
    suspend fun login(username: String, password: String, baseUrlOverride: String? = null): LoginPayload {
        requireSuwayomi(baseUrlOverride?.let { AppPrefs.normalizeServerUrl(it) } ?: prefs.serverUrl)
        @Serializable
        data class Resp(val login: LoginPayload)
        val vars = buildJsonObject {
            put("username", username)
            put("password", password)
        }
        return client.execute(
            query = """
                mutation Login(${'$'}username: String!, ${'$'}password: String!) {
                    login(input: { username: ${'$'}username, password: ${'$'}password }) {
                        accessToken
                        refreshToken
                    }
                }
            """.trimIndent(),
            variables = vars,
            deserializer = Resp.serializer(),
            authenticated = false,
            baseUrlOverride = baseUrlOverride,
        ).login
    }

    suspend fun accountSettings(): AccountSettings {
        @Serializable
        data class Resp(val settings: AccountSettings)
        return client.execute(
            query = "query AccountSettings { settings { authMode authUsername } }",
            deserializer = Resp.serializer(),
        ).settings
    }

    /** Changes the password of the signed-in account, keeping it signed in. */
    suspend fun changeOwnPassword(username: String, currentPassword: String, newPassword: String) {
        if (SuwayomiAuth.hasSettingsPassword(prefs.accessToken)) {
            // Signing in is how the current one is checked: the settings do not ask for it.
            // No sign-in afterwards: the session stays valid and the new one takes a moment to apply.
            login(username, currentPassword)
            setSettingsPassword(newPassword)
        } else {
            setPassword(currentPassword, newPassword)
            // It ends every session of the account, this one included.
            val tokens = login(username, newPassword)
            prefs.setTokens(tokens.accessToken, tokens.refreshToken, username)
        }
    }

    private suspend fun setPassword(oldPassword: String, newPassword: String) {
        @Serializable
        data class Payload(val clientMutationId: String? = null)
        @Serializable
        data class Resp(val setPassword: Payload)
        client.execute(
            query = """
                mutation SetPassword(${'$'}oldPassword: String!, ${'$'}newPassword: String!) {
                    setPassword(input: { oldPassword: ${'$'}oldPassword, newPassword: ${'$'}newPassword }) {
                        clientMutationId
                    }
                }
            """.trimIndent(),
            variables = buildJsonObject {
                put("oldPassword", oldPassword)
                put("newPassword", newPassword)
            },
            deserializer = Resp.serializer(),
        )
    }

    private suspend fun setSettingsPassword(newPassword: String) {
        @Serializable
        data class SettingsWrapper(val authUsername: String? = null)
        @Serializable
        data class SetSettings(val settings: SettingsWrapper)
        @Serializable
        data class Resp(val setSettings: SetSettings)
        val vars = buildJsonObject { put("password", newPassword) }
        client.execute(
            query = """
                mutation ChangePassword(${'$'}password: String!) {
                    setSettings(input: { settings: { authPassword: ${'$'}password } }) {
                        settings { authUsername }
                    }
                }
            """.trimIndent(),
            variables = vars,
            deserializer = Resp.serializer(),
        )
    }

    suspend fun categories(): List<Category> {
        @Serializable
        data class Nodes(val nodes: List<Category> = emptyList())
        @Serializable
        data class Resp(val categories: Nodes)
        return client.execute(
            query = """
                query Categories {
                    categories(order: [{ by: ORDER, byType: ASC }]) {
                        nodes { id name order default mangas { totalCount } }
                    }
                }
            """.trimIndent(),
            deserializer = Resp.serializer(),
        ).categories.nodes
    }

    suspend fun libraryMangas(): List<MangaCard> {
        @Serializable
        data class Nodes(val nodes: List<MangaCard> = emptyList())
        @Serializable
        data class Resp(val mangas: Nodes)
        return client.execute(
            query = """
                query LibraryMangas {
                    mangas(condition: { inLibrary: true }, order: [{ by: TITLE, byType: ASC }]) {
                        nodes {
                            id title thumbnailUrl inLibrary unreadCount downloadCount sourceId
                            status genre inLibraryAt
                            meta { key value }
                            categories { nodes { id } }
                            firstUnreadChapter { id name lastPageRead chapterNumber fetchedAt }
                            latestReadChapter { id name lastReadAt lastPageRead chapterNumber sourceOrder }
                            lastReadChapter { id lastReadAt scanlator }
                            latestUploadedChapter { id uploadDate chapterNumber }
                        }
                    }
                }
            """.trimIndent(),
            deserializer = Resp.serializer(),
        ).mangas.nodes
    }

    suspend fun setMangaInLibrary(id: Int, inLibrary: Boolean): Boolean {
        @Serializable
        data class M(val id: Int, val inLibrary: Boolean)
        @Serializable
        data class Update(val manga: M)
        @Serializable
        data class Resp(val updateManga: Update)
        val vars = buildJsonObject {
            put("id", id)
            put("inLibrary", inLibrary)
        }
        return client.execute(
            query = """
                mutation SetMangaInLibrary(${'$'}id: Int!, ${'$'}inLibrary: Boolean!) {
                    updateManga(input: { id: ${'$'}id, patch: { inLibrary: ${'$'}inLibrary } }) {
                        manga { id inLibrary }
                    }
                }
            """.trimIndent(),
            variables = vars,
            deserializer = Resp.serializer(),
        ).updateManga.manga.inLibrary
    }

    suspend fun updateMangaCategories(id: Int, addIds: List<Int>, removeIds: List<Int>) {
        @Serializable
        data class M(val id: Int)
        @Serializable
        data class Update(val manga: M)
        @Serializable
        data class Resp(val updateMangaCategories: Update)
        val vars = buildJsonObject {
            put("id", id)
            put(
                "patch",
                buildJsonObject {
                    if (addIds.isNotEmpty()) put("addToCategories", buildJsonArray { addIds.forEach { add(JsonPrimitive(it)) } })
                    if (removeIds.isNotEmpty()) put("removeFromCategories", buildJsonArray { removeIds.forEach { add(JsonPrimitive(it)) } })
                },
            )
        }
        client.execute(
            query = """
                mutation UpdateMangaCategories(${'$'}id: Int!, ${'$'}patch: UpdateMangaCategoriesPatchInput!) {
                    updateMangaCategories(input: { id: ${'$'}id, patch: ${'$'}patch }) {
                        manga { id }
                    }
                }
            """.trimIndent(),
            variables = vars,
            deserializer = Resp.serializer(),
        )
    }

    suspend fun updateLibrary(): LibraryJobsInfo {
        @Serializable
        data class Status(val jobsInfo: LibraryJobsInfo)
        @Serializable
        data class Payload(val updateStatus: Status)
        @Serializable
        data class Resp(val updateLibrary: Payload)
        return client.execute(
            query = """
                mutation UpdateLibrary {
                    updateLibrary(input: {}) {
                        updateStatus { jobsInfo { isRunning totalJobs finishedJobs } }
                    }
                }
            """.trimIndent(),
            deserializer = Resp.serializer(),
        ).updateLibrary.updateStatus.jobsInfo
    }

    suspend fun libraryUpdateStatus(): LibraryJobsInfo {
        @Serializable
        data class Status(val jobsInfo: LibraryJobsInfo)
        @Serializable
        data class Resp(val libraryUpdateStatus: Status)
        return client.execute(
            query = """
                query LibraryUpdateStatus {
                    libraryUpdateStatus { jobsInfo { isRunning totalJobs finishedJobs } }
                }
            """.trimIndent(),
            deserializer = Resp.serializer(),
        ).libraryUpdateStatus.jobsInfo
    }

    suspend fun stopLibraryUpdate() {
        @Serializable
        data class Stop(val clientMutationId: String? = null)
        @Serializable
        data class Resp(val updateStop: Stop)
        client.execute(
            query = "mutation StopLibraryUpdate { updateStop(input: {}) { clientMutationId } }",
            deserializer = Resp.serializer(),
        )
    }

    suspend fun manga(id: Int): MangaDetail {
        @Serializable
        data class Resp(val manga: MangaDetail)
        return client.execute(
            query = "query Manga(${'$'}id: Int!) { manga(id: ${'$'}id) { $MANGA_DETAIL_FIELDS } }",
            variables = buildJsonObject { put("id", id) },
            deserializer = Resp.serializer(),
        ).manga
    }

    suspend fun mangaChapters(mangaId: Int): List<Chapter> {
        @Serializable
        data class Nodes(val nodes: List<Chapter> = emptyList())
        @Serializable
        data class Resp(val chapters: Nodes)
        return client.execute(
            query = """
                query MangaChapters(${'$'}mangaId: Int!) {
                    chapters(condition: { mangaId: ${'$'}mangaId }, order: [{ by: SOURCE_ORDER, byType: DESC }]) {
                        nodes { $CHAPTER_FIELDS }
                    }
                }
            """.trimIndent(),
            variables = buildJsonObject { put("mangaId", mangaId) },
            deserializer = Resp.serializer(),
        ).chapters.nodes
    }

    /** Chapters with these ids, from any manga. Unknown ids are simply missing from the result. */
    suspend fun chaptersByIds(ids: List<Int>): List<Chapter> {
        @Serializable
        data class Nodes(val nodes: List<Chapter> = emptyList())
        @Serializable
        data class Resp(val chapters: Nodes)
        return ids.distinct().chunked(CHAPTER_IDS_PER_REQUEST).flatMap { chunk ->
            client.execute(
                query = """
                    query ChaptersByIds(${'$'}ids: [Int!]) {
                        chapters(filter: { id: { in: ${'$'}ids } }) {
                            nodes { $CHAPTER_FIELDS }
                        }
                    }
                """.trimIndent(),
                variables = buildJsonObject {
                    put("ids", buildJsonArray { chunk.forEach { add(JsonPrimitive(it)) } })
                },
                deserializer = Resp.serializer(),
            ).chapters.nodes
        }
    }

    /** The unread chapters of these mangas, as the server has them. */
    suspend fun unreadChapters(mangaIds: List<Int>): List<Chapter> {
        @Serializable
        data class Nodes(val nodes: List<Chapter> = emptyList())
        @Serializable
        data class Resp(val chapters: Nodes)
        return client.execute(
            query = """
                query UnreadChapters(${'$'}mangaIds: [Int!]) {
                    chapters(filter: { mangaId: { in: ${'$'}mangaIds }, isRead: { equalTo: false } }) {
                        nodes { $CHAPTER_FIELDS }
                    }
                }
            """.trimIndent(),
            variables = buildJsonObject { put("mangaIds", buildJsonArray { mangaIds.forEach { add(JsonPrimitive(it)) } }) },
            deserializer = Resp.serializer(),
        ).chapters.nodes
    }

    suspend fun fetchMangaAndChapters(id: Int, fetchManga: Boolean = true, fetchChapters: Boolean = true): FetchMangaAndChaptersResult {
        @Serializable
        data class Resp(val fetchMangaAndChapters: FetchMangaAndChaptersResult)
        val vars = buildJsonObject {
            put("id", id)
            put("fetchManga", fetchManga)
            put("fetchChapters", fetchChapters)
        }
        return client.execute(
            query = """
                mutation FetchMangaAndChapters(${'$'}id: Int!, ${'$'}fetchManga: Boolean!, ${'$'}fetchChapters: Boolean!) {
                    fetchMangaAndChapters(input: { id: ${'$'}id, fetchManga: ${'$'}fetchManga, fetchChapters: ${'$'}fetchChapters }) {
                        manga { $MANGA_DETAIL_FIELDS }
                        chapters { $CHAPTER_FIELDS }
                    }
                }
            """.trimIndent(),
            variables = vars,
            deserializer = Resp.serializer(),
        ).fetchMangaAndChapters
    }

    suspend fun serverDownloads(): List<ServerDownload> {
        @Serializable
        data class Resp(val downloadStatus: ServerQueue)
        return client.execute(
            query = "query DownloadStatus { downloadStatus { $SERVER_QUEUE_FIELDS } }",
            deserializer = Resp.serializer(),
        ).downloadStatus.queue
    }

    /** Starts the server's queue too, and retries the chapters that had failed. */
    suspend fun enqueueServerDownloads(ids: List<Int>): List<ServerDownload> {
        @Serializable
        data class Payload(val downloadStatus: ServerQueue)
        @Serializable
        data class Resp(val enqueueChapterDownloads: Payload)
        return client.execute(
            query = """
                mutation EnqueueChapterDownloads(${'$'}ids: [Int!]!) {
                    enqueueChapterDownloads(input: { ids: ${'$'}ids }) {
                        downloadStatus { $SERVER_QUEUE_FIELDS }
                    }
                }
            """.trimIndent(),
            variables = idsVariables(ids),
            deserializer = Resp.serializer(),
        ).enqueueChapterDownloads.downloadStatus.queue
    }

    suspend fun dequeueServerDownloads(ids: List<Int>): List<ServerDownload> {
        @Serializable
        data class Payload(val downloadStatus: ServerQueue)
        @Serializable
        data class Resp(val dequeueChapterDownloads: Payload)
        return client.execute(
            query = """
                mutation DequeueChapterDownloads(${'$'}ids: [Int!]!) {
                    dequeueChapterDownloads(input: { ids: ${'$'}ids }) {
                        downloadStatus { $SERVER_QUEUE_FIELDS }
                    }
                }
            """.trimIndent(),
            variables = idsVariables(ids),
            deserializer = Resp.serializer(),
        ).dequeueChapterDownloads.downloadStatus.queue
    }

    private fun idsVariables(ids: List<Int>): JsonObject = buildJsonObject {
        put("ids", buildJsonArray { ids.forEach { add(JsonPrimitive(it)) } })
    }

    @Serializable
    private data class ServerQueue(val queue: List<ServerDownload> = emptyList())

    suspend fun fetchChapterPages(chapterId: Int): FetchChapterPagesResult {
        @Serializable
        data class Resp(val fetchChapterPages: FetchChapterPagesResult)
        return client.execute(
            query = """
                mutation FetchChapterPages(${'$'}chapterId: Int!) {
                    fetchChapterPages(input: { chapterId: ${'$'}chapterId }) {
                        pages
                        chapter { id pageCount lastPageRead lastReadAt isRead }
                    }
                }
            """.trimIndent(),
            variables = buildJsonObject { put("chapterId", chapterId) },
            deserializer = Resp.serializer(),
        ).fetchChapterPages
    }

    suspend fun updateChapterProgress(id: Int, lastPageRead: Int? = null, isRead: Boolean? = null) {
        @Serializable
        data class Ch(val id: Int)
        @Serializable
        data class Payload(val chapter: Ch)
        @Serializable
        data class Resp(val updateChapter: Payload)
        val vars = buildJsonObject {
            put("id", id)
            if (lastPageRead != null) put("lastPageRead", lastPageRead)
            if (isRead != null) put("isRead", isRead)
        }
        client.execute(
            query = """
                mutation UpdateChapterProgress(${'$'}id: Int!, ${'$'}lastPageRead: Int, ${'$'}isRead: Boolean) {
                    updateChapter(input: { id: ${'$'}id, patch: { lastPageRead: ${'$'}lastPageRead, isRead: ${'$'}isRead } }) {
                        chapter { id }
                    }
                }
            """.trimIndent(),
            variables = vars,
            deserializer = Resp.serializer(),
        )
    }

    suspend fun updateChapters(ids: List<Int>, isRead: Boolean? = null, isBookmarked: Boolean? = null, lastPageRead: Int? = null) {
        if (ids.isEmpty()) return
        @Serializable
        data class Ch(val id: Int)
        @Serializable
        data class Payload(val chapters: List<Ch> = emptyList())
        @Serializable
        data class Resp(val updateChapters: Payload)
        val vars = buildJsonObject {
            put("ids", buildJsonArray { ids.forEach { add(JsonPrimitive(it)) } })
            put(
                "patch",
                buildJsonObject {
                    if (isRead != null) put("isRead", isRead)
                    if (isBookmarked != null) put("isBookmarked", isBookmarked)
                    if (lastPageRead != null) put("lastPageRead", lastPageRead)
                },
            )
        }
        client.execute(
            query = """
                mutation UpdateChapters(${'$'}ids: [Int!]!, ${'$'}patch: UpdateChapterPatchInput!) {
                    updateChapters(input: { ids: ${'$'}ids, patch: ${'$'}patch }) {
                        chapters { id }
                    }
                }
            """.trimIndent(),
            variables = vars,
            deserializer = Resp.serializer(),
        )
    }

    suspend fun sources(): List<SourceItem> {
        @Serializable
        data class Nodes(val nodes: List<SourceItem> = emptyList())
        @Serializable
        data class Resp(val sources: Nodes)
        return client.execute(
            query = """
                query Sources {
                    sources(order: [{ by: NAME, byType: ASC }]) {
                        nodes { id name displayName lang iconUrl supportsLatest isConfigurable contentWarning }
                    }
                }
            """.trimIndent(),
            deserializer = Resp.serializer(),
        ).sources.nodes
    }

    suspend fun sourceFilters(sourceId: String): List<SourceFilter> {
        @Serializable
        data class Src(val id: String, val filters: List<SourceFilter> = emptyList())
        @Serializable
        data class Resp(val source: Src)
        return client.execute(
            query = """
                query SourceFilters(${'$'}id: LongString!) {
                    source(id: ${'$'}id) {
                        id
                        filters {
                            $FILTER_LEAF_FIELDS
                            ... on GroupFilter {
                                name
                                filters { $FILTER_LEAF_FIELDS }
                            }
                        }
                    }
                }
            """.trimIndent(),
            variables = buildJsonObject { put("id", sourceId) },
            deserializer = Resp.serializer(),
        ).source.filters
    }

    suspend fun fetchSourceManga(
        sourceId: String,
        type: String, // POPULAR, LATEST, SEARCH
        page: Int,
        query: String? = null,
        filters: List<FilterChange> = emptyList(),
    ): FetchSourceMangaResult {
        @Serializable
        data class Resp(val fetchSourceManga: FetchSourceMangaResult)
        val vars = buildJsonObject {
            put("source", sourceId)
            put("type", type)
            put("page", page)
            if (!query.isNullOrBlank()) put("query", query)
            if (filters.isNotEmpty()) {
                put("filters", buildJsonArray { filters.forEach { add(encodeFilterChange(it)) } })
            }
        }
        return client.execute(
            query = """
                mutation FetchSourceManga(
                    ${'$'}source: LongString!
                    ${'$'}type: FetchSourceMangaType!
                    ${'$'}page: Int!
                    ${'$'}query: String
                    ${'$'}filters: [FilterChangeInput!]
                ) {
                    fetchSourceManga(
                        input: { source: ${'$'}source, type: ${'$'}type, page: ${'$'}page, query: ${'$'}query, filters: ${'$'}filters }
                    ) {
                        hasNextPage
                        mangas { id title thumbnailUrl inLibrary unreadCount downloadCount sourceId }
                    }
                }
            """.trimIndent(),
            variables = vars,
            deserializer = Resp.serializer(),
        ).fetchSourceManga
    }

    /** Chapters read, last first. */
    suspend fun history(offset: Int, limit: Int): List<ChapterWithManga> {
        @Serializable
        data class Nodes(val nodes: List<ChapterWithManga> = emptyList())
        @Serializable
        data class Resp(val chapters: Nodes)
        return client.execute(
            query = """
                query History(${'$'}first: Int!, ${'$'}offset: Int!) {
                    chapters(
                        filter: { lastReadAt: { greaterThan: "0" } }
                        order: [{ by: LAST_READ_AT, byType: DESC }]
                        first: ${'$'}first
                        offset: ${'$'}offset
                    ) {
                        nodes { id name isRead lastPageRead lastReadAt manga { id title thumbnailUrl meta { key value } } }
                    }
                }
            """.trimIndent(),
            variables = buildJsonObject {
                put("first", limit)
                put("offset", offset)
            },
            deserializer = Resp.serializer(),
        ).chapters.nodes
    }

    /** Every bookmarked chapter. */
    suspend fun bookmarks(): List<BookmarkedChapter> {
        @Serializable
        data class Nodes(val nodes: List<BookmarkedChapter> = emptyList())
        @Serializable
        data class Resp(val chapters: Nodes)
        return client.execute(
            query = """
                query Bookmarks {
                    chapters(condition: { isBookmarked: true }) {
                        nodes {
                            id name chapterNumber isRead lastPageRead pageCount lastReadAt isBookmarked
                            manga { id title thumbnailUrl meta { key value } }
                        }
                    }
                }
            """.trimIndent(),
            deserializer = Resp.serializer(),
        ).chapters.nodes
    }

    /** What was read from [fromSeconds] (included) to [toSeconds], first first. */
    suspend fun readingsBetween(fromSeconds: Long, toSeconds: Long): List<ChapterWithManga> {
        @Serializable
        data class Nodes(val nodes: List<ChapterWithManga> = emptyList())
        @Serializable
        data class Resp(val chapters: Nodes)
        return client.execute(
            query = """
                query ReadingsBetween(${'$'}from: LongString!, ${'$'}to: LongString!) {
                    chapters(
                        filter: { lastReadAt: { greaterThanOrEqualTo: ${'$'}from, lessThan: ${'$'}to } }
                        order: [{ by: LAST_READ_AT, byType: ASC }]
                    ) {
                        nodes { id lastReadAt manga { id title thumbnailUrl meta { key value } } }
                    }
                }
            """.trimIndent(),
            variables = buildJsonObject {
                put("from", fromSeconds.toString())
                put("to", toSeconds.toString())
            },
            deserializer = Resp.serializer(),
        ).chapters.nodes
    }

    /** Unread library chapters the server found after [sinceSeconds], last first. */
    suspend fun newChapters(sinceSeconds: Long, limit: Int): List<ChapterWithManga> {
        @Serializable
        data class Nodes(val nodes: List<ChapterWithManga> = emptyList())
        @Serializable
        data class Resp(val chapters: Nodes)
        return client.execute(
            query = """
                query NewChapters(${'$'}since: LongString!, ${'$'}first: Int!) {
                    chapters(
                        filter: { inLibrary: { equalTo: true }, isRead: { equalTo: false }, fetchedAt: { greaterThan: ${'$'}since } }
                        order: [{ by: FETCHED_AT, byType: DESC }]
                        first: ${'$'}first
                    ) {
                        nodes {
                            id name fetchedAt
                            manga {
                                id title thumbnailUrl inLibraryAt meta { key value } status unreadCount
                                firstUnreadChapter { id fetchedAt }
                                lastReadChapter { id lastReadAt }
                            }
                        }
                    }
                }
            """.trimIndent(),
            variables = buildJsonObject {
                put("since", sinceSeconds.toString())
                put("first", limit)
            },
            deserializer = Resp.serializer(),
        ).chapters.nodes
    }

    /** Sends the last chapter read to the linked trackers. Does nothing if there are none. */
    suspend fun trackProgress(mangaId: Int) {
        @Serializable
        data class Payload(val clientMutationId: String? = null)
        @Serializable
        data class Resp(val trackProgress: Payload? = null)
        client.execute(
            query = """
                mutation TrackProgress(${'$'}mangaId: Int!) {
                    trackProgress(input: { mangaId: ${'$'}mangaId }) { clientMutationId }
                }
            """.trimIndent(),
            variables = buildJsonObject { put("mangaId", mangaId) },
            deserializer = Resp.serializer(),
        )
    }

    /** Key/value settings kept on the server, shared by every device. */
    suspend fun globalMetas(prefix: String): List<MetaEntry> {
        @Serializable
        data class Nodes(val nodes: List<MetaEntry> = emptyList())
        @Serializable
        data class Resp(val metas: Nodes)
        return client.execute(
            query = """
                query GlobalMetas(${'$'}prefix: String!) {
                    metas(filter: { key: { startsWith: ${'$'}prefix } }) { nodes { key value } }
                }
            """.trimIndent(),
            variables = buildJsonObject { put("prefix", prefix) },
            deserializer = Resp.serializer(),
        ).metas.nodes
    }

    suspend fun setGlobalMeta(key: String, value: String) {
        @Serializable
        data class Payload(val clientMutationId: String? = null)
        @Serializable
        data class Resp(val setGlobalMeta: Payload? = null)
        client.execute(
            query = """
                mutation SetGlobalMeta(${'$'}key: String!, ${'$'}value: String!) {
                    setGlobalMeta(input: { meta: { key: ${'$'}key, value: ${'$'}value } }) { clientMutationId }
                }
            """.trimIndent(),
            variables = buildJsonObject {
                put("key", key)
                put("value", value)
            },
            deserializer = Resp.serializer(),
        )
    }

    suspend fun deleteGlobalMeta(key: String) {
        @Serializable
        data class Payload(val clientMutationId: String? = null)
        @Serializable
        data class Resp(val deleteGlobalMeta: Payload? = null)
        client.execute(
            query = """
                mutation DeleteGlobalMeta(${'$'}key: String!) {
                    deleteGlobalMeta(input: { key: ${'$'}key }) { clientMutationId }
                }
            """.trimIndent(),
            variables = buildJsonObject { put("key", key) },
            deserializer = Resp.serializer(),
        )
    }

    suspend fun updateExclusions(): UpdateExclusions {
        @Serializable
        data class Resp(val userSettings: UpdateExclusions)
        return client.execute(
            query = "query UserUpdateSettings { userSettings { excludeUnreadChapters excludeNotStarted } }",
            deserializer = Resp.serializer(),
        ).userSettings
    }

    /** Makes the server look for chapters also in series with something unread or not started. */
    suspend fun searchEverySeries() {
        @Serializable
        data class Payload(val userSettings: UpdateExclusions)
        @Serializable
        data class Resp(val setUserSettings: Payload)
        client.execute(
            query = """
                mutation SetUserUpdateSettings {
                    setUserSettings(input: { userSettings: { excludeUnreadChapters: false, excludeNotStarted: false } }) {
                        userSettings { excludeUnreadChapters excludeNotStarted }
                    }
                }
            """.trimIndent(),
            deserializer = Resp.serializer(),
        )
    }

    /** Only that: series not started stay as the account has them. */
    suspend fun searchSeriesWithUnread() {
        @Serializable
        data class Payload(val userSettings: UpdateExclusions)
        @Serializable
        data class Resp(val setUserSettings: Payload)
        client.execute(
            query = """
                mutation SearchSeriesWithUnread {
                    setUserSettings(input: { userSettings: { excludeUnreadChapters: false } }) {
                        userSettings { excludeUnreadChapters excludeNotStarted }
                    }
                }
            """.trimIndent(),
            deserializer = Resp.serializer(),
        )
    }

    /** One metadata entry per manga id. */
    suspend fun setMangaMetas(metas: Map<Int, MetaEntry>) {
        @Serializable
        data class Payload(val clientMutationId: String? = null)
        @Serializable
        data class Resp(val setMangaMetas: Payload? = null)
        val items = buildJsonArray {
            metas.forEach { (mangaId, meta) ->
                val entry = buildJsonObject {
                    put("key", meta.key)
                    put("value", meta.value)
                }
                add(
                    buildJsonObject {
                        put("mangaIds", buildJsonArray { add(JsonPrimitive(mangaId)) })
                        put("metas", buildJsonArray { add(entry) })
                    },
                )
            }
        }
        client.execute(
            query = """
                mutation SetMangaMetas(${'$'}items: [SetMangaMetasItemInput!]!) {
                    setMangaMetas(input: { items: ${'$'}items }) { clientMutationId }
                }
            """.trimIndent(),
            variables = buildJsonObject { put("items", items) },
            deserializer = Resp.serializer(),
        )
    }

    private fun encodeFilterChange(fc: FilterChange): JsonObject = buildJsonObject {
        put("position", fc.position)
        fc.checkBoxState?.let { put("checkBoxState", it) }
        fc.selectState?.let { put("selectState", it) }
        fc.textState?.let { put("textState", it) }
        fc.triState?.let { put("triState", it) }
        if (fc.sortIndex != null && fc.sortAscending != null) {
            put(
                "sortState",
                buildJsonObject {
                    put("index", fc.sortIndex)
                    put("ascending", fc.sortAscending)
                },
            )
        }
        fc.groupChange?.let { put("groupChange", encodeFilterChange(it)) }
    }

    companion object {
        private const val CHAPTER_IDS_PER_REQUEST = 200

        private const val MANGA_DETAIL_FIELDS = """
            id title thumbnailUrl inLibrary unreadCount downloadCount sourceId
            description author artist genre status realUrl initialized
            lastFetchedAt chaptersLastFetchedAt
            meta { key value }
            source { id displayName }
            categories { nodes { id name } }
            firstUnreadChapter { id name lastPageRead chapterNumber fetchedAt }
            lastReadChapter { id name lastPageRead lastReadAt }
        """

        private const val SERVER_QUEUE_FIELDS = """queue { state progress chapter { id mangaId } }"""

        private const val CHAPTER_FIELDS = """
            id mangaId name chapterNumber sourceOrder scanlator uploadDate
            isRead isBookmarked isDownloaded lastPageRead lastReadAt pageCount fetchedAt
        """

        private const val FILTER_LEAF_FIELDS = """
            __typename
            ... on CheckBoxFilter { name defaultBool: default }
            ... on HeaderFilter { name }
            ... on SelectFilter { name defaultSelect: default values }
            ... on SeparatorFilter { name }
            ... on SortFilter { name values defaultSort: default { index ascending } }
            ... on TextFilter { name defaultText: default }
            ... on TriStateFilter { name defaultTriState: default }
        """
    }
}
