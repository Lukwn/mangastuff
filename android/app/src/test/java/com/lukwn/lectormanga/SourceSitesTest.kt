package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.network.SourceItem
import com.lukwn.lectormanga.ui.browse.onePerSite
import com.lukwn.lectormanga.ui.browse.pickLanguage
import org.junit.Assert.assertEquals
import org.junit.Test

/** Same cases as the web's `source-utils.test.ts`. */
class SourceSitesTest {
    private fun source(name: String, lang: String, icon: String = "/icon/$name") =
        SourceItem(id = "$icon-$name-$lang", name = name, displayName = "$name ($lang)", lang = lang, iconUrl = icon)

    private val dex = listOf("all", "en", "es", "fr").map { source("MangaDex", it) }

    @Test
    fun languageFollowsTheOrderOfPreference() {
        assertEquals("es", pickLanguage(listOf("all", "en", "es"), listOf("es", "en")))
        assertEquals("en", pickLanguage(listOf("all", "en", "fr"), listOf("es", "en")))
    }

    @Test
    fun regionalLanguageAcceptsItsBaseOrAnotherRegion() {
        assertEquals("es", pickLanguage(listOf("es-419", "es"), listOf("es-ES")))
        assertEquals("es-419", pickLanguage(listOf("en", "es-419"), listOf("es-ES", "en")))
    }

    @Test
    fun fallsBackToTheFirstLanguage() {
        assertEquals("ja", pickLanguage(listOf("ja", "ko"), listOf("es")))
    }

    @Test
    fun aSiteWithManyLanguagesIsKeptOnce() {
        val sites = onePerSite(dex + source("TuManga", "es"), listOf("es", "en"))
        assertEquals(listOf("MangaDex (es)", "TuManga (es)"), sites.sources.map { it.displayName })
        assertEquals(4, sites.languages.size)
    }

    @Test
    fun sitesOnlyInAnotherLanguageAreStillSearched() {
        val sites = onePerSite(dex + source("Asura", "en"), listOf("es"))
        assertEquals(listOf("es", "en"), sites.sources.map { it.lang })
    }

    @Test
    fun extensionsWhoseSourcesShareANameAreNotMixed() {
        val sites = onePerSite(listOf(source("Manga", "es", "/icon/a"), source("Manga", "en", "/icon/b")), listOf("es"))
        assertEquals(2, sites.sources.size)
        assertEquals(emptyList<String>(), sites.languages)
    }
}
