import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { MangaDetailFragment } from '../../graphql/generated/graphql';
import type { DiscoverMedia } from '../home/anilist-client';
import { DiscoverPreviewDialog } from '../home/discover-preview-dialog';
import { DiscoverShelf } from '../home/discover-shelf';
import { mediaRecommendationsQueryOptions } from '../home/home-queries';
import { buildLibraryIndex, findInLibrary } from '../home/home-utils';
import { aniListIdQueryOptions, useHiddenMedia } from '../home/recommendation-queries';
import { libraryMangasQueryOptions } from '../library/library-queries';
import { useMangaPageSettings } from './manga-settings';

/**
 * What AniList readers recommend after this manga. Folded, it asks AniList for nothing.
 * Being an extra, it says nothing if the manga is not on AniList or the request fails.
 */
export function SimilarMangas({ manga }: { manga: MangaDetailFragment }) {
  const queryClient = useQueryClient();
  const open = useMangaPageSettings((state) => state.showSimilar);
  const setOpen = useMangaPageSettings((state) => state.setShowSimilar);
  const [selected, setSelected] = useState<DiscoverMedia | null>(null);

  const library = useQuery({ ...libraryMangasQueryOptions(), enabled: open });
  const libraryIndex = useMemo(() => buildLibraryIndex(library.data ?? []), [library.data]);
  const hidden = useHiddenMedia();
  const mediaId = useQuery(aniListIdQueryOptions(queryClient, manga, open));
  const similar = useQuery(mediaRecommendationsQueryOptions(mediaId.data ?? 0, open && Boolean(mediaId.data)));
  const items = useMemo(
    () => (similar.data ?? []).filter((media) => !hidden.data?.has(media.id)),
    [similar.data, hidden.data],
  );

  const loading = mediaId.isLoading || similar.isLoading;
  if (open && !loading && items.length === 0) return null;

  return (
    <section aria-label="Similares" className="space-y-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 text-lg font-semibold tracking-tight hover:text-white"
      >
        Similares
        <span aria-hidden="true" className={`text-neutral-500 transition-transform ${open ? 'rotate-90' : ''}`}>
          ›
        </span>
      </button>
      {open &&
        (loading ? (
          <div className="flex gap-3 overflow-hidden" aria-busy="true">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="aspect-[2/3] w-28 shrink-0 animate-pulse rounded-lg bg-neutral-900 sm:w-36" />
            ))}
          </div>
        ) : (
          <DiscoverShelf items={items} originFilter="ALL" libraryIndex={libraryIndex} onSelect={setSelected} />
        ))}
      {selected && (
        <DiscoverPreviewDialog
          key={selected.id}
          media={selected}
          libraryMatch={findInLibrary(selected, libraryIndex)}
          onSelectMedia={setSelected}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}
