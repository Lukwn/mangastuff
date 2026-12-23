import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ShelfSkeleton } from '../../components/feedback';
import { Icon } from '../../components/icon';
import type { MangaDetailFragment } from '../../graphql/generated/graphql';
import type { DiscoverMedia } from '../home/anilist-client';
import { DiscoverPreviewDialog } from '../home/discover-preview-dialog';
import { DiscoverShelf } from '../home/discover-shelf';
import { mediaConnectionsQueryOptions } from '../home/home-queries';
import { buildLibraryIndex, findInLibrary } from '../home/home-utils';
import { aniListIdQueryOptions, useHiddenMedia } from '../home/recommendation-queries';
import { libraryMangasQueryOptions } from '../library/library-queries';
import { useMangaPageSettings } from './manga-settings';

/**
 * What AniList readers recommend after this manga. Folded, it does not look for it there.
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
  const similar = useQuery(mediaConnectionsQueryOptions(mediaId.data ?? 0, open && Boolean(mediaId.data)));
  const items = useMemo(
    () => (similar.data?.recommendations ?? []).filter((media) => !hidden.data?.has(media.id)),
    [similar.data, hidden.data],
  );

  const loading = mediaId.isLoading || similar.isLoading;
  if (open && !loading && items.length === 0) return null;

  return (
    <section aria-label={`Parecidos a ${manga.title}`} className="space-y-6">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="title flex max-w-full items-end gap-3 text-left text-[2.75rem] text-balance hover:text-obi sm:text-[4.5rem]"
      >
        <span className="min-w-0">Parecidos a {manga.title}</span>
        <Icon name="down" className={`mb-1 size-7 text-faint transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open &&
        (loading ? (
          <ShelfSkeleton />
        ) : (
          <DiscoverShelf lead items={items} originFilter="ALL" libraryIndex={libraryIndex} onSelect={setSelected} />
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
