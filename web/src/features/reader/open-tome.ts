import { type MouseEvent, useCallback } from 'react';
import { create } from 'zustand';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import { coverOf } from '../../lib/own-cover';
import { useReaderSettings } from './reader-settings';
import { isVertical } from './tome-utils';

export interface Opening {
  mangaId: number;
  chapterId: number;
  /** Page the reader will start at. */
  startPage: number;
  cover: string;
  /** Where the cover was on the page. */
  from: DOMRect | null;
}

/** The volume being opened, drawn by <TomeOpening>. */
export const useOpening = create<{ opening: Opening | null }>()(() => ({ opening: null }));

/**
 * Click handler for the links that go from a manga to where it was left: instead of jumping,
 * its cover opens like that of a printed volume. Webtoons were never one, so they do not.
 */
export function useOpenTome(manga: {
  id: number;
  thumbnailUrl?: string | null;
  meta: readonly { key: string; value: string }[];
  genre: readonly string[];
}) {
  const enabled = useReaderSettings((state) => state.tomeOpening);
  const { id, genre } = manga;
  const thumbnail = coverOf(manga);
  return useCallback(
    (
      event: MouseEvent<HTMLElement>,
      chapter: Pick<ChapterListItemFragment, 'id' | 'lastPageRead'> & { isRead?: boolean },
      /** A cover other than the one of the manga, and where it is on the page. */
      volume?: { cover: string; art: HTMLElement | null },
    ) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (!enabled || !(volume?.cover ?? thumbnail) || isVertical(genre)) return;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      event.preventDefault();
      const art = volume ? volume.art : document.querySelector<HTMLElement>('[data-tome]');
      const cover = volume?.cover ?? (art?.querySelector('img')?.currentSrc || thumbnail!);
      useOpening.setState({
        opening: {
          mangaId: id,
          chapterId: chapter.id,
          startPage: chapter.isRead ? 0 : chapter.lastPageRead,
          cover,
          from: art?.getBoundingClientRect() ?? null,
        },
      });
    },
    [enabled, id, thumbnail, genre],
  );
}
