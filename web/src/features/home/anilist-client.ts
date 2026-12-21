// Public AniList GraphQL client for discovery shelves (no auth, CORS-enabled).

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

export type DiscoverOrigin = 'ALL' | 'JP' | 'KR' | 'CN';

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
