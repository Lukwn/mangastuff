package com.lukwn.lectormanga.data.discover

import com.lukwn.lectormanga.data.network.MangaCard
import com.lukwn.lectormanga.ui.common.FormatUtils

/** AniList genres and tags with their Spanish label (same lists as the web, home-utils.ts). */
object DiscoverGenres {
    val genres: Map<String, String> = linkedMapOf(
        "Action" to "Acción",
        "Adventure" to "Aventura",
        "Fantasy" to "Fantasía",
        "Romance" to "Romance",
        "Comedy" to "Comedia",
        "Drama" to "Drama",
        "Mystery" to "Misterio",
        "Psychological" to "Psicológico",
        "Sci-Fi" to "Ciencia ficción",
        "Supernatural" to "Sobrenatural",
        "Horror" to "Terror",
        "Thriller" to "Suspense",
        "Sports" to "Deportes",
        "Slice of Life" to "Recuentos de la vida",
        "Mecha" to "Mecha",
    )

    val tags: Map<String, String> = linkedMapOf(
        "Isekai" to "Isekai",
        "Reincarnation" to "Reencarnación",
        "Age Regression" to "Regresión",
        "Time Loop" to "Bucle temporal",
        "Time Manipulation" to "Viajes en el tiempo",
        "Dungeon" to "Mazmorras",
        "Video Games" to "Videojuegos",
        "Virtual World" to "Mundo virtual",
        "Cultivation" to "Cultivación",
        "Wuxia" to "Wuxia",
        "Martial Arts" to "Artes marciales",
        "Swordplay" to "Espadas",
        "Magic" to "Magia",
        "Super Power" to "Superpoderes",
        "Necromancy" to "Nigromancia",
        "Demons" to "Demonios",
        "Vampire" to "Vampiros",
        "Zombie" to "Zombis",
        "Survival" to "Supervivencia",
        "Death Game" to "Juego mortal",
        "Post-Apocalyptic" to "Postapocalíptico",
        "Revenge" to "Venganza",
        "Kingdom Management" to "Gestión de reinos",
        "Villainess" to "Villana",
        "School" to "Escolar",
        "Gore" to "Gore",
    )

    private val genreByName: Map<String, String> = buildMap {
        genres.forEach { (genre, label) ->
            put(FormatUtils.normalizeForSearch(genre), genre)
            put(FormatUtils.normalizeForSearch(label), genre)
        }
        put("sci fi", "Sci-Fi")
        put("vida cotidiana", "Slice of Life")
    }

    fun label(genre: String): String = genres[genre] ?: genre

    /**
     * Most frequent genres of the library, by their AniList name: sources write them in any
     * language, and AniList silently ignores the ones it does not know.
     */
    fun top(mangas: List<MangaCard>, limit: Int): List<String> =
        mangas
            .flatMap { manga -> manga.genre.mapNotNull { genreByName[FormatUtils.normalizeForSearch(it)] }.distinct() }
            .groupingBy { it }
            .eachCount()
            .entries
            .sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key })
            .take(limit)
            .map { it.key }
}
