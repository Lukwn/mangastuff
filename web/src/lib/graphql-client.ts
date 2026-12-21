import type { TypedDocumentString } from '../graphql/generated/graphql';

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

/** Runs a codegen-typed operation against Suwayomi and returns its `data`. */
export async function execute<TResult, TVariables>(
  document: TypedDocumentString<TResult, TVariables>,
  ...[variables, options]: ExecuteArgs<TVariables>
): Promise<TResult> {
  const response = await fetch(GRAPHQL_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/graphql-response+json, application/json',
    },
    body: JSON.stringify({ query: document.toString(), variables }),
    signal: options?.signal,
    keepalive: options?.keepalive,
  });

  let body: GraphQLResponse<TResult>;
  try {
    body = (await response.json()) as GraphQLResponse<TResult>;
  } catch {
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
