package com.lukwn.lectormanga.data.clips

import java.io.File
import java.io.IOException
import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient

@Serializable
data class Clip(
    val id: String,
    val mangaId: Int,
    val mangaTitle: String,
    val chapterId: Int,
    val chapterName: String,
    /** 0-based. */
    val page: Int,
    val pageCount: Int,
    val area: Area,
    /** Pixels of the crop. */
    val width: Int,
    val height: Int,
    /** Milliseconds. */
    val createdAt: Long,
    val imageUrl: String? = null,
    /** The image, while the clipping is only on this device. */
    @Transient val pendingFile: File? = null,
)

/** A clipping just cut out, not saved yet. */
class ClipDraft(
    val mangaId: Int,
    val mangaTitle: String,
    val chapterId: Int,
    val chapterName: String,
    val page: Int,
    val pageCount: Int,
    val area: Area,
    val width: Int,
    val height: Int,
    val image: ByteArray,
)

class ClipsException(message: String, val code: Int) : IOException(message)
