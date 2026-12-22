package com.lukwn.lectormanga.data.storage

import java.io.ByteArrayOutputStream
import java.io.Closeable
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.OutputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.channels.FileChannel
import java.nio.charset.StandardCharsets
import java.util.zip.Inflater
import java.util.zip.InflaterInputStream

data class ZipPageEntry(
    val name: String,
    val compressionMethod: Int,
    val compressedSize: Long,
    val uncompressedSize: Long,
    val localHeaderOffset: Long,
)

/**
 * Lightweight seekable ZIP/CBZ reader over a [FileChannel].
 * Reads only the Central Directory into memory and extracts individual page entries
 * on demand without decompressing or scanning the whole archive.
 */
class SeekableZipReader(
    private val channel: FileChannel,
    private val closeable: Closeable,
) : Closeable {

    private val entries: List<ZipPageEntry> by lazy { readCentralDirectory() }

    val pages: List<ZipPageEntry> by lazy {
        entries.filter { isImageName(it.name) }.sortedWith { a, b -> naturalCompare(a.name, b.name) }
    }

    /** Contents of a small non-page entry (e.g. metadata), or null if missing or oversized. */
    @Synchronized
    fun readEntry(name: String): ByteArray? {
        val entry = entries.firstOrNull { it.name == name } ?: return null
        if (entry.uncompressedSize > MAX_IN_MEMORY_ENTRY) return null
        val out = ByteArrayOutputStream(entry.uncompressedSize.toInt())
        copyEntry(entry, out)
        return out.toByteArray()
    }

    private fun readCentralDirectory(): List<ZipPageEntry> {
        val fileSize = channel.size()
        if (fileSize < EOCD_MIN_SIZE) return emptyList()

        val searchSize = minOf(fileSize, (EOCD_MIN_SIZE + MAX_COMMENT_SIZE).toLong()).toInt()
        val tailOffset = fileSize - searchSize
        val tailBuf = ByteBuffer.allocate(searchSize).order(ByteOrder.LITTLE_ENDIAN)
        readFully(tailBuf, tailOffset)

        var eocdPosInBuf = -1
        for (i in (searchSize - EOCD_MIN_SIZE) downTo 0) {
            if (tailBuf.getInt(i) == EOCD_SIGNATURE) {
                val commentLen = tailBuf.getShort(i + 20).toInt() and 0xFFFF
                if (i + EOCD_MIN_SIZE + commentLen == searchSize) {
                    eocdPosInBuf = i
                    break
                }
            }
        }
        if (eocdPosInBuf == -1) return emptyList()

        val totalEntries = tailBuf.getShort(eocdPosInBuf + 10).toInt() and 0xFFFF
        val cdSize = tailBuf.getInt(eocdPosInBuf + 12).toLong() and 0xFFFFFFFFL
        val cdOffset = tailBuf.getInt(eocdPosInBuf + 16).toLong() and 0xFFFFFFFFL
        if (cdOffset < 0 || cdSize <= 0 || cdOffset + cdSize > fileSize) return emptyList()

        val cdBuf = ByteBuffer.allocate(cdSize.toInt()).order(ByteOrder.LITTLE_ENDIAN)
        readFully(cdBuf, cdOffset)

        val entries = ArrayList<ZipPageEntry>(totalEntries)
        var pos = 0
        for (idx in 0 until totalEntries) {
            if (pos + 46 > cdBuf.limit()) break
            if (cdBuf.getInt(pos) != CD_SIGNATURE) break

            val method = cdBuf.getShort(pos + 10).toInt() and 0xFFFF
            val compressedSize = cdBuf.getInt(pos + 20).toLong() and 0xFFFFFFFFL
            val uncompressedSize = cdBuf.getInt(pos + 24).toLong() and 0xFFFFFFFFL
            val nameLen = cdBuf.getShort(pos + 28).toInt() and 0xFFFF
            val extraLen = cdBuf.getShort(pos + 30).toInt() and 0xFFFF
            val commentLen = cdBuf.getShort(pos + 32).toInt() and 0xFFFF
            val localOffset = cdBuf.getInt(pos + 42).toLong() and 0xFFFFFFFFL

            val nameStart = pos + 46
            if (nameStart + nameLen > cdBuf.limit()) break
            val nameBytes = ByteArray(nameLen)
            cdBuf.position(nameStart)
            cdBuf.get(nameBytes)
            val name = String(nameBytes, StandardCharsets.UTF_8)

            pos = nameStart + nameLen + extraLen + commentLen

            if (name.endsWith("/")) continue
            if (method == METHOD_STORED || method == METHOD_DEFLATED) {
                entries.add(
                    ZipPageEntry(
                        name = name,
                        compressionMethod = method,
                        compressedSize = compressedSize,
                        uncompressedSize = uncompressedSize,
                        localHeaderOffset = localOffset,
                    ),
                )
            }
        }

        return entries
    }

    @Synchronized
    fun extractEntryToFile(entry: ZipPageEntry, destFile: File) {
        destFile.parentFile?.mkdirs()
        val tempFile = File(destFile.parentFile, "${destFile.name}.tmp")
        try {
            FileOutputStream(tempFile).use { out -> copyEntry(entry, out) }
            if (destFile.exists()) destFile.delete()
            if (!tempFile.renameTo(destFile)) {
                tempFile.copyTo(destFile, overwrite = true)
                tempFile.delete()
            }
        } catch (t: Throwable) {
            tempFile.delete()
            throw t
        }
    }

    private fun copyEntry(entry: ZipPageEntry, out: OutputStream) {
        val header = ByteBuffer.allocate(30).order(ByteOrder.LITTLE_ENDIAN)
        readFully(header, entry.localHeaderOffset)
        if (header.getInt(0) != LOCAL_HEADER_SIGNATURE) {
            throw IOException("Invalid ZIP local header for ${entry.name}")
        }
        val nameLen = header.getShort(26).toInt() and 0xFFFF
        val extraLen = header.getShort(28).toInt() and 0xFFFF
        val dataOffset = entry.localHeaderOffset + 30L + nameLen + extraLen

        val bounded = ChannelBoundedInputStream(channel, dataOffset, entry.compressedSize)
        if (entry.compressionMethod == METHOD_STORED) {
            bounded.copyTo(out, BUFFER_SIZE)
        } else {
            val inflater = Inflater(true)
            try {
                InflaterInputStream(bounded, inflater, BUFFER_SIZE).copyTo(out, BUFFER_SIZE)
            } finally {
                inflater.end()
            }
        }
    }

    private fun readFully(buf: ByteBuffer, position: Long) {
        buf.clear()
        var offset = position
        while (buf.hasRemaining()) {
            val read = channel.read(buf, offset)
            if (read <= 0) throw IOException("Unexpected EOF while reading ZIP at $offset")
            offset += read
        }
        buf.flip()
    }

    override fun close() {
        runCatching { closeable.close() }
    }

    private class ChannelBoundedInputStream(
        private val channel: FileChannel,
        private var pos: Long,
        private var remaining: Long,
    ) : java.io.InputStream() {
        private val single = ByteArray(1)

        override fun read(): Int {
            val n = read(single, 0, 1)
            return if (n <= 0) -1 else single[0].toInt() and 0xFF
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (remaining <= 0L) return -1
            val toRead = minOf(len.toLong(), remaining).toInt()
            val buf = ByteBuffer.wrap(b, off, toRead)
            val n = channel.read(buf, pos)
            if (n <= 0) return -1
            pos += n
            remaining -= n
            return n
        }
    }

    companion object {
        private const val EOCD_SIGNATURE = 0x06054B50
        private const val CD_SIGNATURE = 0x02014B50
        private const val LOCAL_HEADER_SIGNATURE = 0x04034B50
        private const val EOCD_MIN_SIZE = 22
        private const val MAX_COMMENT_SIZE = 65535
        private const val BUFFER_SIZE = 32 * 1024
        private const val MAX_IN_MEMORY_ENTRY = 1024L * 1024L
        const val METHOD_STORED = 0
        const val METHOD_DEFLATED = 8

        private val IMAGE_EXTENSIONS = setOf("jpg", "jpeg", "png", "webp", "gif", "avif", "bmp")

        fun open(file: File): SeekableZipReader {
            val raf = RandomAccessFile(file, "r")
            return SeekableZipReader(raf.channel, raf)
        }

        fun isImageName(name: String): Boolean {
            val base = name.substringAfterLast('/')
            if (base.startsWith(".") || base.equals("__MACOSX", ignoreCase = true)) return false
            val ext = base.substringAfterLast('.', "").lowercase()
            return ext in IMAGE_EXTENSIONS
        }

        fun naturalCompare(a: String, b: String): Int {
            var ia = 0
            var ib = 0
            val la = a.length
            val lb = b.length
            while (ia < la && ib < lb) {
                val ca = a[ia]
                val cb = b[ib]
                if (ca.isDigit() && cb.isDigit()) {
                    var za = ia
                    while (za < la && a[za] == '0') za++
                    var zb = ib
                    while (zb < lb && b[zb] == '0') zb++
                    var ea = za
                    while (ea < la && a[ea].isDigit()) ea++
                    var eb = zb
                    while (eb < lb && b[eb].isDigit()) eb++

                    val lenA = ea - za
                    val lenB = eb - zb
                    if (lenA != lenB) return lenA.compareTo(lenB)
                    for (k in 0 until lenA) {
                        val cmp = a[za + k].compareTo(b[zb + k])
                        if (cmp != 0) return cmp
                    }
                    if ((ea - ia) != (eb - ib)) return (ea - ia).compareTo(eb - ib)
                    ia = ea
                    ib = eb
                } else {
                    val cmp = ca.lowercaseChar().compareTo(cb.lowercaseChar())
                    if (cmp != 0) return cmp
                    ia++
                    ib++
                }
            }
            return (la - ia).compareTo(lb - ib)
        }
    }
}
