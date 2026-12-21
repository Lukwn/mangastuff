// Public AniList GraphQL client for discovery shelves (no auth, CORS-enabled).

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

interface AniListResponse {
  data?: {
    trending?: AniListPage;
    newReleases?: AniListPage;
    popularReleasing?: AniListPage;
    topRated?: AniListPage;
    recommended?: AniListPage;
  } | null;
  errors?: Array<{ message?: string }>;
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

  const response = await fetch(ANILIST_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ query: DISCOVER_HOME_QUERY, variables }),
    signal,
  });

  if (response.status === 429) {
    throw new Error('AniList ha limitado las peticiones temporalmente. Inténtalo en unos segundos.');
  }

  let body: AniListResponse;
  try {
    body = (await response.json()) as AniListResponse;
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

  return {
    trending: body.data.trending?.media ?? [],
    newReleases: body.data.newReleases?.media ?? [],
    popularReleasing: body.data.popularReleasing?.media ?? [],
    topRated: body.data.topRated?.media ?? [],
    recommended: body.data.recommended?.media ?? [],
  };
}

interface AniListBrowseResponse {
  data?: {
    browse?: {
      pageInfo?: { hasNextPage?: boolean };
      media?: DiscoverMedia[];
    };
  } | null;
  errors?: Array<{ message?: string }>;
}

const DISCOVER_BROWSE_QUERY = `
query DiscoverBrowse(
  $page: Int!
  $country: CountryCode
  $genres: [String]
  $status: MediaStatus
  $statusIn: [MediaStatus]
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

/** Paginated AniList catalog with origin, genre, status and sort filters. */
export async function fetchDiscoverBrowse({
  page,
  origin,
  genres,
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
  if (status !== 'ALL') {
    variables.status = status;
  } else if (sort === 'NEW') {
    variables.statusIn = ['RELEASING', 'FINISHED'];
  }
  if (sort === 'NEW') {
    variables.minStartDate = minStartDate;
  }

  const response = await fetch(ANILIST_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ query: DISCOVER_BROWSE_QUERY, variables }),
    signal,
  });

  if (response.status === 429) {
    throw new Error('AniList ha limitado las peticiones temporalmente. Inténtalo en unos segundos.');
  }

  let body: AniListBrowseResponse;
  try {
    body = (await response.json()) as AniListBrowseResponse;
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
  if (!response.ok || !body.data?.browse) {
    throw new Error(`Error al consultar AniList (HTTP ${response.status}).`);
  }

  return {
    items: body.data.browse.media ?? [],
    hasNextPage: Boolean(body.data.browse.pageInfo?.hasNextPage),
  };
}

interface RecommendedMedia extends DiscoverMedia {
  isAdult?: boolean | null;
}

interface AniListRecommendationsResponse {
  data?: {
    media?: {
      recommendations?: {
        nodes?: Array<{
          mediaRecommendation?: RecommendedMedia | null;
        } | null>;
      };
    } | null;
  } | null;
  errors?: Array<{ message?: string }>;
}

const MEDIA_RECOMMENDATIONS_QUERY = `
query MediaRecommendations($id: Int!) {
  media: Media(id: $id, type: MANGA) {
    recommendations(page: 1, perPage: 10, sort: [RATING_DESC]) {
      nodes {
        mediaRecommendation {
          isAdult
          ${MEDIA_FIELDS}
        }
      }
    }
  }
}
`;

/** Fetches similar manga/manhwa recommendations for a given AniList entry. */
export async function fetchMediaRecommendations(mediaId: number, signal?: AbortSignal): Promise<DiscoverMedia[]> {
  const response = await fetch(ANILIST_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ query: MEDIA_RECOMMENDATIONS_QUERY, variables: { id: mediaId } }),
    signal,
  });

  if (!response.ok) return [];
  let body: AniListRecommendationsResponse;
  try {
    body = (await response.json()) as AniListRecommendationsResponse;
  } catch {
    return [];
  }
  if (body.errors?.length) return [];

  const seen = new Set<number>();
  const results: DiscoverMedia[] = [];
  for (const node of body.data?.media?.recommendations?.nodes ?? []) {
    const item = node?.mediaRecommendation;
    if (!item || item.isAdult || item.format === 'NOVEL' || seen.has(item.id)) continue;
    seen.add(item.id);
    results.push(item);
  }
  return results;
}
