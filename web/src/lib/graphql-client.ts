import type { TypedDocumentString } from '../graphql/generated/graphql';
import { isTokenStale, isUnauthorizedGraphQLErrors, refreshAccessToken, useAuthStore } from './auth';

// Same origin everywhere: Vite proxies /api in dev, Caddy in production.
const GRAPHQL_ENDPOINT = '/api/graphql';

export interface GraphQLErrorEntry {
  message: string;
  path?: readonly (string | number)[];
  extensions?: Record<string, unknown>;
}

interface GraphQLResponse<TResult> {
  data?: TResult | null;
  errors?: GraphQLErrorEntry[];
}

/**
 * Suwayomi puts the whole Java stack trace in `message`, prefixed with
 * "Exception while fetching data (/path) : ". Keep only the readable first line.
 */
export function conciseErrorMessage(message: string): string {
  const firstLine = message.split(/\r?\n/, 1)[0] ?? '';
  const text = firstLine.replace(/^Exception while fetching data \([^)]*\)\s*:\s*/, '').trim();
  if (text === 'Forbidden') return 'Tu cuenta no tiene permiso para hacer esto.';
  if (text && text !== 'null') return text;
  // No message (e.g. "null" from a NullPointerException): name the exception instead.
  const exception = /^\s*(?:[\w$]+\.)*([\w$]+(?:Exception|Error))\b/m.exec(message);
  return exception?.[1] ?? (message.trim() || 'Error del servidor');
}

/** The server answered, but with GraphQL errors (partial data is treated as failure). */
export class GraphQLRequestError extends Error {
  /** Full error entries as returned (stack traces included), for debugging. */
  readonly errors: readonly GraphQLErrorEntry[];

  constructor(errors: readonly GraphQLErrorEntry[]) {
    super(errors.map((error) => conciseErrorMessage(error.message)).join('; ') || 'GraphQL error');
    this.name = 'GraphQLRequestError';
    this.errors = errors;
  }
}

/** Transport-level failure: non-2xx status without a GraphQL body. */
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, statusText: string) {
    super(`HTTP ${status} ${statusText}`.trim());
    this.name = 'HttpError';
    this.status = status;
  }
}

export interface ExecuteOptions {
  signal?: AbortSignal;
  /** Let the request outlive the page (e.g. saving progress on pagehide). */
  keepalive?: boolean;
}

// Operations without variables get `Exact<{ [key: string]: never }>` from codegen.
type ExecuteArgs<TVariables> =
  TVariables extends Record<string, never>
    ? [variables?: undefined, options?: ExecuteOptions]
    : [variables: TVariables, options?: ExecuteOptions];

function sendGraphQLRequest<TResult, TVariables>(
  document: TypedDocumentString<TResult, TVariables>,
  variables: TVariables | undefined,
  options: ExecuteOptions | undefined,
  token: string | null,
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/graphql-response+json, application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return fetch(GRAPHQL_ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query: document.toString(), variables }),
    signal: options?.signal,
    keepalive: options?.keepalive,
  });
}

/**
 * Renews an expired access token before anything is sent with it, so that no screen has to
 * wait for the session to be checked. Offline, the old one is what there is.
 */
export async function renewedToken(signal: AbortSignal | undefined): Promise<string | null> {
  signal?.throwIfAborted();
  await refreshAccessToken();
  const { accessToken, authRequired } = useAuthStore.getState();
  if (authRequired) throw new HttpError(401, 'Unauthorized');
  return accessToken;
}

/** Whether the access token has expired (or is about to) and can be renewed. */
export function isSessionStale(): boolean {
  const { accessToken, refreshToken } = useAuthStore.getState();
  return accessToken !== null && refreshToken !== null && isTokenStale(accessToken, 15_000);
}

/** Runs a codegen-typed operation against Suwayomi and returns its `data`. */
export async function execute<TResult, TVariables>(
  document: TypedDocumentString<TResult, TVariables>,
  ...[variables, options]: ExecuteArgs<TVariables>
): Promise<TResult> {
  const { accessToken, setAuthRequired } = useAuthStore.getState();
  // Only awaited when stale: a `keepalive` request on pagehide has to leave at once.
  const token = isSessionStale() ? await renewedToken(options?.signal) : accessToken;
  let response = await sendGraphQLRequest(document, variables, options, token);
  let body: GraphQLResponse<TResult> | null = null;
  let unauthorized = response.status === 401;

  if (!unauthorized) {
    try {
      body = (await response.json()) as GraphQLResponse<TResult>;
      unauthorized = isUnauthorizedGraphQLErrors(body.errors);
    } catch {
      throw new HttpError(response.status, response.statusText);
    }
  }

  if (unauthorized && useAuthStore.getState().refreshToken) {
    const freshToken = await refreshAccessToken();
    if (freshToken) {
      response = await sendGraphQLRequest(document, variables, options, freshToken);
      body = null;
      unauthorized = response.status === 401;
      if (!unauthorized) {
        try {
          body = (await response.json()) as GraphQLResponse<TResult>;
          unauthorized = isUnauthorizedGraphQLErrors(body.errors);
        } catch {
          throw new HttpError(response.status, response.statusText);
        }
      }
    }
  }

  if (unauthorized) {
    setAuthRequired(true);
    throw new HttpError(401, response.statusText || 'Unauthorized');
  }

  if (!body) {
    throw new HttpError(response.status, response.statusText);
  }
  if (body.errors?.length) {
    throw new GraphQLRequestError(body.errors);
  }
  if (!response.ok || body.data == null) {
    throw new HttpError(response.status, response.statusText);
  }
  return body.data;
}
