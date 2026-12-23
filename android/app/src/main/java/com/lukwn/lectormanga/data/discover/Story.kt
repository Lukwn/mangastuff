package com.lukwn.lectormanga.data.discover

import com.lukwn.lectormanga.data.network.DiscoverMedia
import com.lukwn.lectormanga.data.network.RelationEdge

// The web has the same in `features/home/story.ts`: change both.

/** In the order they are shown. [relation] is AniList's name for it. */
enum class StoryKind(val relation: String) { PREQUEL("PREQUEL"), SEQUEL("SEQUEL"), PARENT("PARENT") }

data class StoryGroup(val kind: StoryKind, val media: List<DiscoverMedia>)

private const val PER_KIND = 3

/** Where the story of a manga comes from and where it goes on. Adult works only if [inLibrary]. */
fun storyOf(relations: List<RelationEdge>, inLibrary: (DiscoverMedia) -> Boolean): List<StoryGroup> =
    StoryKind.entries.mapNotNull { kind ->
        val media = relations.filter { it.relationType == kind.relation }
            .mapNotNull { it.node }
            .filter { it.type == "MANGA" && it.format != "NOVEL" && (it.isAdult != true || inLibrary(it)) }
            .distinctBy { it.id }
            .take(PER_KIND)
        StoryGroup(kind, media).takeIf { media.isNotEmpty() }
    }
