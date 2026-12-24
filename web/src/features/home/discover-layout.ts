// What goes where in «Descubrir», and what is said of each manga. Pure functions; Android has the
// same rules in DiscoverLayout.kt: change both together.

import { creatorsOf } from '../author/authors';
import type { DiscoverMedia } from './anilist-client';
import { genreLabel, mediaStatusLabel, originLabel } from './home-utils';
import type { BecauseShelf, RecommendedItem } from './recommender';

/** How many of the first suggestions can open the section, if one has a wide illustration. */
const LEAD_CANDIDATES = 3;
const GRID_SIZE = 6;
/** Rows of covers are always full. */
const ROW_SIZE = 3;
const POPULAR_SIZE = 10;

export interface DiscoverLayout {
  lead: RecommendedItem | null;
  more: RecommendedItem[];
  because: BecauseShelf[];
  popular: DiscoverMedia[];
  newReleases: DiscoverMedia[];
}

/** No manga shows twice, and none that is known: in the library or hidden. */
export function layoutDiscover({
  forYou,
  because,
  trending,
  newReleases,
  isKnown,
}: {
  forYou: readonly RecommendedItem[];
  because: readonly BecauseShelf[];
  trending: readonly DiscoverMedia[];
  newReleases: readonly DiscoverMedia[];
  isKnown: (media: DiscoverMedia) => boolean;
}): DiscoverLayout {
  const used = new Set<number>();
  /** The first `limit` that are neither known nor above. */
  const fresh = <T>(items: readonly T[], mediaOf: (item: T) => DiscoverMedia, limit: number): T[] => {
    const seen = new Set<number>();
    return items
      .filter((item) => {
        const media = mediaOf(item);
        if (used.has(media.id) || seen.has(media.id) || isKnown(media)) return false;
        seen.add(media.id);
        return true;
      })
      .slice(0, limit);
  };
  const take = (items: readonly DiscoverMedia[]) => items.forEach((media) => used.add(media.id));
  const same = (media: DiscoverMedia) => media;

  const suggested = fresh(forYou, (item) => item.media, GRID_SIZE + 1);
  const lead = suggested.slice(0, LEAD_CANDIDATES).find((item) => item.media.bannerImage) ?? suggested[0] ?? null;
  const more = suggested.filter((item) => item !== lead).slice(0, GRID_SIZE);
  take([...(lead ? [lead] : []), ...more].map((item) => item.media));

  const shelves = because.flatMap((shelf) => {
    const available = fresh(shelf.items, same, GRID_SIZE);
    const size = available.length >= GRID_SIZE ? GRID_SIZE : available.length >= ROW_SIZE ? ROW_SIZE : 0;
    if (size === 0) return [];
    const items = available.slice(0, size);
    take(items);
    return [{ ...shelf, items }];
  });

  let popular = fresh(trending, same, POPULAR_SIZE);
  if (popular.length < ROW_SIZE) popular = [];
  take(popular);

  return { lead, more, because: shelves, popular, newReleases: fresh(newReleases, same, GRID_SIZE) };
}

export interface ReasonPart {
  text: string;
  /** A title or a genre, to be set apart. */
  strong?: boolean;
}

const joined = (names: readonly string[]): ReasonPart[] =>
  names.flatMap((name, index) => {
    const part = { text: name, strong: true };
    if (index === 0) return [part];
    return [{ text: index === names.length - 1 ? ' y ' : ', ' }, part];
  });

/** Why the first suggestion is there. */
export function leadReason(reasons: readonly string[], genreLabels: readonly string[]): ReasonPart[] {
  if (reasons.length > 0) {
    return [{ text: 'Para ti, porque lees ' }, ...joined(reasons.slice(0, 2)), { text: '.' }];
  }
  if (genreLabels.length === 0) return [{ text: 'Para ti.' }];
  const genres = genreLabels.map((genre) => genre.toLowerCase());
  return [{ text: 'Para ti, por los géneros de tu biblioteca: ' }, ...joined(genres), { text: '.' }];
}

/** How many volumes it has, known only once it has finished. */
export function volumeCount(media: DiscoverMedia): number | null {
  return media.status === 'FINISHED' && media.volumes && media.volumes > 0 ? media.volumes : null;
}

export function volumesLabel(media: DiscoverMedia): string | null {
  const count = volumeCount(media);
  if (count !== null) return `${count} ${count === 1 ? 'tomo' : 'tomos'}, terminado`;
  if (media.status === 'FINISHED') return 'Terminado';
  return media.status === 'NOT_YET_RELEASED' ? null : mediaStatusLabel(media.status);
}

/** «Acción, aventura y drama»; with mixed origins, «Manhwa, acción y drama». */
export function genresLabel(media: DiscoverMedia, limit: number, mixedOrigins: boolean): string | null {
  const origin = mixedOrigins && media.countryOfOrigin !== 'JP' ? originLabel(media.countryOfOrigin) : null;
  const genres = media.genres.slice(0, limit).map((genre) => genreLabel(genre).toLowerCase());
  const last = genres.pop();
  const list = last === undefined ? '' : genres.length > 0 ? `${genres.join(', ')} y ${last}` : last;
  if (origin) return list ? `${origin}, ${list}` : origin;
  return list ? list.charAt(0).toUpperCase() + list.slice(1) : null;
}

/** Who made it, two at most. */
export function authorsLabel(media: DiscoverMedia): string | null {
  const names = creatorsOf(media.staff?.edges ?? []).flatMap(({ name }) => name.full ?? name.native ?? []);
  return names.slice(0, 2).join(' y ') || null;
}
