import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import { localesOf, useVolumes } from '../covers/volume-queries';
import { isVertical } from '../reader/tome-utils';
import { type VolumeGroup, groupByVolume } from './volume-groups';

/** Past this the list is shown, and volumes arriving later do not take its place by themselves. */
export const VOLUMES_WAIT_MS = 2500;

export function useVolumeGroups(
  manga: { id: number; title: string; meta: readonly { key: string; value: string }[]; genre: readonly string[] },
  chapters: readonly ChapterListItemFragment[],
  /** Volumes are the view to be shown. */
  wanted: boolean,
) {
  // A webtoon never had volumes.
  const vertical = isVertical(manga.genre);
  const { volumes, loading } = useVolumes(manga, !vertical && chapters.length > 0);
  const groups: VolumeGroup<ChapterListItemFragment>[] | null = useMemo(
    () => (vertical ? null : groupByVolume(volumes, chapters)),
    [vertical, volumes, chapters],
  );

  /** Cover URL by group key. */
  const covers = useMemo(() => {
    const locale = localesOf(volumes)[0];
    const map = new Map<string, string>();
    for (const group of groups ?? []) {
      if (group.volume === null) continue;
      const found = volumes.find((item) => Number(item.volume) === Number(group.volume))?.covers;
      const cover = found?.find((item) => item.locale === locale) ?? found?.[0];
      if (cover) map.set(group.key, cover.imageUrl);
    }
    return map;
  }, [volumes, groups]);

  const waiting = loading && groups === null;
  const [lapsed, setLapsed] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLapsed(true), VOLUMES_WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  const resume = useCallback(() => setLapsed(false), []);

  return { groups, covers, pending: wanted && waiting && !lapsed, lapsed, resume };
}
