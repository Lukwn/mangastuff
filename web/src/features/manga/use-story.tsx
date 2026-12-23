import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';
import type { MangaDetailFragment } from '../../graphql/generated/graphql';
import type { DiscoverMedia } from '../home/anilist-client';
import { DiscoverPreviewDialog } from '../home/discover-preview-dialog';
import { mediaConnectionsQueryOptions } from '../home/home-queries';
import { buildLibraryIndex, findInLibrary, storedAniListId } from '../home/home-utils';
import { aniListIdQueryOptions } from '../home/recommendation-queries';
import { StoryTitles } from '../home/story-titles';
import { storyGroups } from '../home/story';
import { libraryMangasQueryOptions } from '../library/library-queries';

/**
 * Where the story comes from and where it goes on, as rows of facts. Being an extra, it says
 * nothing while loading or on failure.
 */
export function useStory(manga: MangaDetailFragment): { facts: [label: string, value: ReactNode][]; preview: ReactNode } {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<DiscoverMedia | null>(null);
  // A title search costs AniList quota: not for a manga one is only looking at.
  const enabled = manga.inLibrary || Boolean(storedAniListId(manga.meta));
  const mediaId = useQuery(aniListIdQueryOptions(queryClient, manga, enabled));
  const connections = useQuery(mediaConnectionsQueryOptions(mediaId.data ?? 0, enabled && Boolean(mediaId.data)));
  const relations = enabled ? connections.data?.relations : undefined;
  const library = useQuery({ ...libraryMangasQueryOptions(), enabled: Boolean(relations?.length) });
  const libraryIndex = useMemo(() => buildLibraryIndex(library.data ?? []), [library.data]);
  // The titles are the library's: without it they would change under the reader's eyes.
  const groups = relations && !library.isPending ? storyGroups(relations, libraryIndex) : [];

  return {
    facts: groups.map(({ label, entries }) => [
      label,
      <StoryTitles key={label} entries={entries} linkLibrary onPreview={setSelected} />,
    ]),
    preview: selected && (
      <DiscoverPreviewDialog
        key={selected.id}
        media={selected}
        libraryMatch={findInLibrary(selected, libraryIndex)}
        onSelectMedia={setSelected}
        onClose={() => setSelected(null)}
      />
    ),
  };
}
