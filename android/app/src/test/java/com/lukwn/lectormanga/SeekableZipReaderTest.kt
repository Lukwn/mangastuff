package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.storage.SeekableZipReader
import java.io.File
import java.io.FileOutputStream
import java.util.zip.CRC32
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class SeekableZipReaderTest {
    @get:Rule
    val tempFolder = TemporaryFolder()

    @Test
    fun readsAndExtractsStoredAndDeflatedEntriesInNaturalOrder() {
        val cbz = tempFolder.newFile("sample.cbz")
        val page1 = "PAGE_1_BYTES".toByteArray()
        val page2 = "PAGE_2_BYTES".toByteArray()
        val page10 = "PAGE_10_REPEATED_".repeat(50).toByteArray()

        ZipOutputStream(FileOutputStream(cbz)).use { zip ->
            writeStored(zip, "10.jpg", page10)
            writeStored(zip, "2.png", page2)
            writeDeflated(zip, "1.jpg", page1)
            writeStored(zip, "ComicInfo.xml", "<ComicInfo/>".toByteArray())
            writeStored(zip, ".hidden.jpg", byteArrayOf(1, 2, 3))
        }

        SeekableZipReader.open(cbz).use { reader ->
            assertEquals(listOf("1.jpg", "2.png", "10.jpg"), reader.pages.map { it.name })

            val out1 = File(tempFolder.root, "out1.jpg")
            reader.extractEntryToFile(reader.pages[0], out1)
            assertArrayEquals(page1, out1.readBytes())

            val out2 = File(tempFolder.root, "out2.png")
            reader.extractEntryToFile(reader.pages[1], out2)
            assertArrayEquals(page2, out2.readBytes())

            val out10 = File(tempFolder.root, "out10.jpg")
            reader.extractEntryToFile(reader.pages[2], out10)
            assertArrayEquals(page10, out10.readBytes())
        }
    }

    @Test
    fun handlesCorruptOrEmptyArchive() {
        val empty = tempFolder.newFile("empty.cbz")
        empty.writeBytes(byteArrayOf(0, 1, 2, 3))
        SeekableZipReader.open(empty).use { reader ->
            assertTrue(reader.pages.isEmpty())
        }
    }

    private fun writeStored(zip: ZipOutputStream, name: String, data: ByteArray) {
        val crc = CRC32().apply { update(data) }
        val entry = ZipEntry(name).apply {
            method = ZipEntry.STORED
            size = data.size.toLong()
            compressedSize = data.size.toLong()
            this.crc = crc.value
        }
        zip.putNextEntry(entry)
        zip.write(data)
        zip.closeEntry()
    }

    private fun writeDeflated(zip: ZipOutputStream, name: String, data: ByteArray) {
        val entry = ZipEntry(name).apply { method = ZipEntry.DEFLATED }
        zip.putNextEntry(entry)
        zip.write(data)
        zip.closeEntry()
    }
}
