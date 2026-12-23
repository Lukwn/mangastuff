import { useEffect } from 'react';
import type { MangaDetailFragment } from '../../graphql/generated/graphql';
import { useEndingData } from './use-ending-data';

/** Mounted by the reader near the end of a series: the closing page opens with everything at hand. */
export function EndingWarmup({ manga }: { manga: MangaDetailFragment }) {
  useEndingData(manga);
  useEffect(() => {
    void import('./ending-page').catch(() => undefined);
  }, []);
  return null;
}
