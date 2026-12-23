// Public AniList GraphQL client for discovery shelves (no auth, CORS-enabled).

import { type MediaRecommendation, bestTitleMatch, cleanTitle } from './recommender';

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

export type DiscoverOrigin = 'ALL' | 'JP' | 'KR' | 'CN';
export type DiscoverStatus = 'ALL' | 'RELEASING' | 'FINISHED';
export type DiscoverSort = 'TRENDING' | 'POPULAR' | 'SCORE' | 'NEW';

export interface DiscoverPageResult {
  items: DiscoverMedia[];
  hasNextPage: boolean;
}

export interface DiscoverMedia {
  id: number;
  title: {
    romaji: string | null;
    english: string | null;
    native: string | null;
  };
  synonyms: string[];
  coverImage: {
    large: string | null;
    extraLarge: string | null;
    color: string | null;
  };
  bannerImage: string | null;
  averageScore: number | null;
  popularity: number | null;
  status: string | null;
  countryOfOrigin: string | null;
  format: string | null;
  genres: string[];
  chapters: number | null;
  startDate: {
    year: number | null;
    month: number | null;
  } | null;
  siteUrl: string | null;
  description: string | null;
}

export interface DiscoverHomeData {
  trending: DiscoverMedia[];
  newReleases: DiscoverMedia[];
  popularReleasing: DiscoverMedia[];
  topRated: DiscoverMedia[];
  recommended: DiscoverMedia[];
}

interface AniListPage {
  media: DiscoverMedia[];
}

/** Runs a query against AniList. Any GraphQL error counts as a failure. */
async function anilistRequest<TData>(
  query: string,
  variables: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<TData> {
  const response = await fetch(ANILIST_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ query, variables }),
    signal,
  });

  if (response.status === 429) {
    throw new Error('AniList ha limitado las peticiones temporalmente. Inténtalo en unos segundos.');
  }

  let body: { data?: TData | null; errors?: Array<{ message?: string }> };
  try {
    body = (await response.json()) as typeof body;
  } catch {
    throw new Error(`Error al consultar AniList (HTTP ${response.status}).`);
  }

  if (body.errors?.length) {
    const message = body.errors
      .map((error) => error.message)
      .filter((text): text is string => Boolean(text))
      .join('; ');
    throw new Error(message || 'Error al consultar AniList.');
  }
  if (!response.ok || !body.data) {
    throw new Error(`Error al consultar AniList (HTTP ${response.status}).`);
  }
  return body.data;
}

const MEDIA_FIELDS = `
  id
  title {
    romaji
    english
    native
  }
  synonyms
  coverImage {
    large
    extraLarge
    color
  }
  bannerImage
  averageScore
  popularity
  status
  countryOfOrigin
  format
  genres
  chapters
  startDate {
    year
    month
  }
  siteUrl
  description(asHtml: false)
`;

const DISCOVER_HOME_QUERY = `
query DiscoverHome(
  $country: CountryCode
  $genres: [String]
  $hasGenres: Boolean!
  $minStartDate: FuzzyDateInt
) {
  trending: Page(page: 1, perPage: 16) {
    media(
      type: MANGA
      format_in: [MANGA, ONE_SHOT]
      countryOfOrigin: $country
      isAdult: false
      sort: [TRENDING_DESC, POPULARITY_DESC]
    ) {
      ${MEDIA_FIELDS}
    }
  }
  newReleases: Page(page: 1, perPage: 16) {
    media(
      type: MANGA
      format_in: [MANGA, ONE_SHOT]
      countryOfOrigin: $country
      isAdult: false
      status_in: [RELEASING, FINISHED]
      startDate_greater: $minStartDate
      sort: [POPULARITY_DESC]
    ) {
      ${MEDIA_FIELDS}
    }
  }
  popularReleasing: Page(page: 1, perPage: 16) {
    media(
      type: MANGA
      format_in: [MANGA, ONE_SHOT]
      countryOfOrigin: $country
      isAdult: false
      status: RELEASING
      sort: [POPULARITY_DESC]
    ) {
      ${MEDIA_FIELDS}
    }
  }
  topRated: Page(page: 1, perPage: 16) {
    media(
      type: MANGA
      format_in: [MANGA, ONE_SHOT]
      countryOfOrigin: $country
      isAdult: false
      sort: [SCORE_DESC, POPULARITY_DESC]
    ) {
      ${MEDIA_FIELDS}
    }
  }
  recommended: Page(page: 1, perPage: 20) @include(if: $hasGenres) {
    media(
      type: MANGA
      format_in: [MANGA, ONE_SHOT]
      countryOfOrigin: $country
      isAdult: false
      genre_in: $genres
      sort: [SCORE_DESC, POPULARITY_DESC]
    ) {
      ${MEDIA_FIELDS}
    }
  }
}
`;

export interface FetchDiscoverHomeParams {
  origin: DiscoverOrigin;
  genres: readonly string[];
  minStartDate: number;
  signal?: AbortSignal;
}

/** Fetches all discovery shelves in a single AniList request. */
export async function fetchDiscoverHome({
  origin,
  genres,
  minStartDate,
  signal,
}: FetchDiscoverHomeParams): Promise<DiscoverHomeData> {
  // IMPORTANT: Omit optional filter variables instead of sending `null` — AniList treats
  // explicit `null` as `IS NULL` and returns empty results.
  const variables: Record<string, unknown> = {
    hasGenres: genres.length > 0,
    minStartDate,
  };
  if (origin !== 'ALL') {
    variables.country = origin;
  }
  if (genres.length > 0) {
    variables.genres = [...genres];
  }

  const data = await anilistRequest<{
    trending?: AniListPage;
    newReleases?: AniListPage;
    popularReleasing?: AniListPage;
    topRated?: AniListPage;
    recommended?: AniListPage;
  }>(DISCOVER_HOME_QUERY, variables, signal);

  return {
    trending: data.trending?.media ?? [],
    newReleases: data.newReleases?.media ?? [],
    popularReleasing: data.popularReleasing?.media ?? [],
    topRated: data.topRated?.media ?? [],
    recommended: data.recommended?.media ?? [],
  };
}

const DISCOVER_BROWSE_QUERY = `
query DiscoverBrowse(
  $page: Int!
  $country: CountryCode
  $genres: [String]
  $status: MediaStatus
  $statusIn: [MediaStatus]
  $tags: [String]
  $minTagRank: Int
  $minStartDate: FuzzyDateInt
  $sort: [MediaSort]
) {
  browse: Page(page: $page, perPage: 24) {
    pageInfo {
      hasNextPage
    }
    media(
      type: MANGA
      format_in: [MANGA, ONE_SHOT]
      countryOfOrigin: $country
      genre_in: $genres
      tag_in: $tags
      minimumTagRank: $minTagRank
      status: $status
      status_in: $statusIn
      startDate_greater: $minStartDate
      isAdult: false
      sort: $sort
    ) {
      ${MEDIA_FIELDS}
    }
  }
}
`;

export interface FetchDiscoverBrowseParams {
  page: number;
  origin: DiscoverOrigin;
  genres: readonly string[];
  tags: readonly string[];
  status: DiscoverStatus;
  sort: DiscoverSort;
  minStartDate: number;
  signal?: AbortSignal;
}

const SORT_MAP: Record<DiscoverSort, string[]> = {
  TRENDING: ['TRENDING_DESC', 'POPULARITY_DESC'],
  POPULAR: ['POPULARITY_DESC'],
  SCORE: ['SCORE_DESC', 'POPULARITY_DESC'],
  NEW: ['POPULARITY_DESC'],
};

/** A tag must describe the manga, not just appear in it (AniList ranks them 0–100). */
const MIN_TAG_RANK = 60;

/** Paginated AniList catalog with origin, genre, tag, status and sort filters. */
export async function fetchDiscoverBrowse({
  page,
  origin,
  genres,
  tags,
  status,
  sort,
  minStartDate,
  signal,
}: FetchDiscoverBrowseParams): Promise<DiscoverPageResult> {
  // Omit unset optional variables — AniList treats explicit `null` as IS NULL.
  const variables: Record<string, unknown> = {
    page,
    sort: SORT_MAP[sort],
  };
  if (origin !== 'ALL') variables.country = origin;
  if (genres.length > 0) variables.genres = [...genres];
  if (tags.length > 0) {
    variables.tags = [...tags];
    variables.minTagRank = MIN_TAG_RANK;
  }
  if (status !== 'ALL') {
    variables.status = status;
  } else if (sort === 'NEW') {
    variables.statusIn = ['RELEASING', 'FINISHED'];
  }
  if (sort === 'NEW') {
    variables.minStartDate = minStartDate;
  }

  const { browse } = await anilistRequest<{
    browse?: { pageInfo?: { hasNextPage?: boolean }; media?: DiscoverMedia[] };
  }>(DISCOVER_BROWSE_QUERY, variables, signal);

  return {
    items: browse?.media ?? [],
    hasNextPage: Boolean(browse?.pageInfo?.hasNextPage),
  };
}

const MEDIA_CONNECTIONS_QUERY = `
query MediaConnections($id: Int!) {
  media: Media(id: $id, type: MANGA) {
    relations {
      edges {
        relationType(version: 2)
        node {
          type
          isAdult
          ${MEDIA_FIELDS}
        }
      }
    }
    recommendations(page: 1, perPage: 25, sort: [RATING_DESC]) {
      nodes {
        rating
        mediaRecommendation {
          type
          isAdult
          ${MEDIA_FIELDS}
        }
      }
    }
  }
}
`;

interface RecommendationNode<TMedia> {
  rating?: number | null;
  mediaRecommendation?: (TMedia & { type?: string; isAdult?: boolean | null; format?: string | null }) | null;
}

/** Recommended mangas of a node list: no anime, novels, adult entries or repeated ones. */
function recommendedMangas<TMedia extends { id: number }>(
  nodes: readonly (RecommendationNode<TMedia> | null)[] | undefined,
): { media: TMedia; rating: number }[] {
  const seen = new Set<number>();
  const result: { media: TMedia; rating: number }[] = [];
  for (const node of nodes ?? []) {
    const media = node?.mediaRecommendation;
    if (!media || media.type !== 'MANGA' || media.isAdult || media.format === 'NOVEL') continue;
    if (seen.has(media.id)) continue;
    seen.add(media.id);
    result.push({ media, rating: node.rating ?? 0 });
  }
  return result;
}

/** A work tied to another: its prequel, an adaptation… */
export interface MediaRelation {
  relationType: string;
  media: DiscoverMedia & { type?: string; isAdult?: boolean | null };
}

export interface MediaConnections {
  /** Mangas AniList readers recommend after this one, most voted first. */
  recommendations: DiscoverMedia[];
  relations: MediaRelation[];
}

export async function fetchMediaConnections(mediaId: number, signal?: AbortSignal): Promise<MediaConnections> {
  const { media } = await anilistRequest<{
    media?: {
      relations?: { edges?: { relationType: string; node: MediaRelation['media'] | null }[] };
      recommendations?: { nodes?: (RecommendationNode<DiscoverMedia> | null)[] };
    } | null;
  }>(MEDIA_CONNECTIONS_QUERY, { id: mediaId }, signal);
  return {
    recommendations: recommendedMangas(media?.recommendations?.nodes).map((item) => item.media),
    relations: (media?.relations?.edges ?? []).flatMap(({ relationType, node }) =>
      node ? [{ relationType, media: node }] : [],
    ),
  };
}

const MEDIA_CAST_QUERY = `
query MediaCast($id: Int!) {
  media: Media(id: $id, type: MANGA) {
    characters(sort: [ROLE, RELEVANCE, ID], perPage: 25) {
      edges {
        role
        node {
          id
          name {
            full
            native
          }
          image {
            large
          }
        }
      }
    }
  }
}
`;

export interface CastMember {
  id: number;
  /** MAIN, SUPPORTING or BACKGROUND. */
  role: string | null;
  name: string;
  native: string | null;
  image: string | null;
}

interface CharacterEdge {
  role: string | null;
  node: {
    id: number;
    name: { full: string | null; native: string | null };
    image: { large: string | null } | null;
  };
}

/** Names and portraits only: descriptions and alternative names give the story away. */
export async function fetchCast(mediaId: number, signal?: AbortSignal): Promise<CastMember[]> {
  const { media } = await anilistRequest<{ media?: { characters?: { edges?: CharacterEdge[] } } | null }>(
    MEDIA_CAST_QUERY,
    { id: mediaId },
    signal,
  );
  return (media?.characters?.edges ?? []).map(({ role, node: { id, name, image } }) => ({
    id,
    role,
    name: name.full ?? name.native ?? '?',
    native: name.full ? name.native : null,
    // AniList's placeholder is not a portrait.
    image: image?.large && !image.large.endsWith('/default.jpg') ? image.large : null,
  }));
}

const RECOMMENDATION_GRAPH_QUERY = `
query RecommendationGraph($ids: [Int]) {
  page: Page(page: 1, perPage: 25) {
    media(id_in: $ids, type: MANGA) {
      id
      recommendations(page: 1, perPage: 25, sort: [RATING_DESC]) {
        nodes {
          rating
          mediaRecommendation {
            id
            type
            format
            isAdult
          }
        }
      }
    }
  }
}
`;

/** Ids and votes of what is recommended after each of `ids` (up to 25), in one request. */
export async function fetchRecommendationGraph(
  ids: readonly number[],
  signal?: AbortSignal,
): Promise<Map<number, MediaRecommendation[]>> {
  const { page } = await anilistRequest<{
    page?: {
      media?: { id: number; recommendations?: { nodes?: (RecommendationNode<{ id: number }> | null)[] } }[];
    };
  }>(RECOMMENDATION_GRAPH_QUERY, { ids: [...ids] }, signal);
  return new Map(
    (page?.media ?? []).map((media) => [
      media.id,
      recommendedMangas(media.recommendations?.nodes).map((item) => ({ id: item.media.id, rating: item.rating })),
    ]),
  );
}

const MEDIA_BY_ID_QUERY = `
query MediaById($ids: [Int]) {
  page: Page(page: 1, perPage: 50) {
    media(id_in: $ids, type: MANGA, isAdult: false) {
      ${MEDIA_FIELDS}
    }
  }
}
`;

const MEDIA_ART_QUERY = `
query MediaArt($id: Int!) {
  media: Media(id: $id, type: MANGA) {
    title {
      romaji
      english
    }
    bannerImage
    coverImage {
      extraLarge
    }
  }
}
`;

export interface MediaArt {
  title: { romaji: string | null; english: string | null };
  bannerImage: string | null;
  coverImage: { extraLarge: string | null };
}

/** Large images of one entry. */
export async function fetchMediaArt(mediaId: number, signal?: AbortSignal): Promise<MediaArt> {
  const { media } = await anilistRequest<{ media?: MediaArt | null }>(MEDIA_ART_QUERY, { id: mediaId }, signal);
  return media ?? { title: { romaji: null, english: null }, bannerImage: null, coverImage: { extraLarge: null } };
}

/** Up to 50 entries by id, in no particular order. */
export async function fetchMediaByIds(ids: readonly number[], signal?: AbortSignal): Promise<DiscoverMedia[]> {
  if (ids.length === 0) return [];
  const { page } = await anilistRequest<{ page?: AniListPage }>(MEDIA_BY_ID_QUERY, { ids: [...ids] }, signal);
  return page?.media ?? [];
}

/**
 * Which AniList entry each title is, or null if none fits. All titles travel in one
 * request, but AniList counts each search against its limit of 30 per minute.
 */
export async function matchTitles(titles: readonly string[], signal?: AbortSignal): Promise<(number | null)[]> {
  if (titles.length === 0) return [];
  const variables: Record<string, string> = {};
  const parameters: string[] = [];
  const searches: string[] = [];
  titles.forEach((title, index) => {
    variables[`q${index}`] = cleanTitle(title);
    parameters.push(`$q${index}: String`);
    searches.push(`
  s${index}: Page(page: 1, perPage: 5) {
    media(search: $q${index}, type: MANGA, format_in: [MANGA, ONE_SHOT]) {
      id
      title {
        romaji
        english
        native
      }
      synonyms
      popularity
    }
  }`);
  });
  const query = `query MatchTitles(${parameters.join(', ')}) {${searches.join('')}\n}`;
  const data = await anilistRequest<Record<string, AniListPage | undefined>>(query, variables, signal);
  return titles.map((title, index) => bestTitleMatch(title, data[`s${index}`]?.media ?? []));
}

const MANGA_STAFF_QUERY = `
query MangaStaff($id: Int!) {
  media: Media(id: $id, type: MANGA) {
    staff(sort: [RELEVANCE], perPage: 12) {
      edges {
        role
        node {
          id
          name {
            full
            native
          }
        }
      }
    }
  }
}
`;

const STAFF_QUERY = `
query Staff($id: Int!, $page: Int!) {
  staff: Staff(id: $id) {
    id
    name {
      full
      native
    }
    yearsActive
    staffMedia(type: MANGA, sort: [POPULARITY_DESC], page: $page, perPage: 25) {
      pageInfo {
        hasNextPage
      }
      edges {
        staffRole
        node {
          isAdult
          ${MEDIA_FIELDS}
        }
      }
    }
  }
}
`;

/** At most 100 works: AniList limits requests. */
const MAX_STAFF_PAGES = 4;

export interface StaffRef {
  id: number;
  name: { full: string | null; native: string | null };
}

export interface StaffEdge {
  role: string | null;
  node: StaffRef;
}

export interface StaffWorkEdge {
  staffRole: string | null;
  node: DiscoverMedia & { isAdult?: boolean | null };
}

export interface Staff extends StaffRef {
  yearsActive: number[] | null;
}

/** Everyone who took part in a manga, the most relevant first. */
export async function fetchMangaStaff(mediaId: number, signal?: AbortSignal): Promise<StaffEdge[]> {
  const { media } = await anilistRequest<{ media?: { staff?: { edges?: StaffEdge[] } } | null }>(
    MANGA_STAFF_QUERY,
    { id: mediaId },
    signal,
  );
  return media?.staff?.edges ?? [];
}

/** A person and the manga they took part in, the most popular first. */
export async function fetchStaff(staffId: number, signal?: AbortSignal): Promise<{ staff: Staff; works: StaffWorkEdge[] }> {
  type Response = Staff & {
    staffMedia?: { pageInfo?: { hasNextPage?: boolean }; edges?: StaffWorkEdge[] };
  };
  const works: StaffWorkEdge[] = [];
  for (let page = 1; ; page += 1) {
    const { staff } = await anilistRequest<{ staff?: Response | null }>(STAFF_QUERY, { id: staffId, page }, signal);
    if (!staff) throw new Error('AniList no ha devuelto al autor.');
    const { staffMedia, ...person } = staff;
    works.push(...(staffMedia?.edges ?? []));
    if (page === MAX_STAFF_PAGES || !staffMedia?.pageInfo?.hasNextPage) return { staff: person, works };
  }
}
