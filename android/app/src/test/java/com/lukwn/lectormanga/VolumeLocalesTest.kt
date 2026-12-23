package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.covers.Volume
import com.lukwn.lectormanga.data.covers.VolumeCover
import com.lukwn.lectormanga.ui.covers.localeLabel
import com.lukwn.lectormanga.ui.covers.localesOf
import org.junit.Assert.assertEquals
import org.junit.Test

/** Same cases as web/src/features/covers/volume-queries.test.ts. */
class VolumeLocalesTest {
    private fun volume(number: Int, vararg locales: String) = Volume(
        "$number",
        locales.mapIndexed { index, locale -> VolumeCover(locale, "/$number-$locale-$index") },
    )

    @Test
    fun `puts first the locale with most volumes, counting each volume once`() {
        assertEquals(
            listOf("ja", "en", "ko"),
            localesOf(listOf(volume(1, "ja", "ko", "ko", "ko"), volume(2, "ja"), volume(3, "ja", "en"))),
        )
    }

    @Test
    fun `breaks ties by es, es-la, en, ja and then the rest`() {
        assertEquals(listOf("es", "es-la", "en", "ja", "ko"), localesOf(listOf(volume(1, "ko", "ja", "en", "es-la", "es"))))
        assertEquals(emptyList<String>(), localesOf(emptyList()))
    }

    @Test
    fun `names them in Spanish`() {
        assertEquals("Inglés", localeLabel("en"))
        assertEquals("Español (Latinoamérica)", localeLabel("es-la"))
    }
}
