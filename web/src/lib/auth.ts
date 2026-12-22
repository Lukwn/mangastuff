import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { LoginDocument, RefreshTokenDocument } from '../graphql/generated/graphql';

const GRAPHQL_ENDPOINT = '/api/graphql';
const AUTH_COOKIE_NAME = 'suwayomi-server-token';

/**
 * Suwayomi returns HTTP 200 with a GraphQL `UnauthorizedException` instead of HTTP 401
 * when an authenticated field is queried without a valid JWT under `UI_LOGIN`.
 */
export function isUnauthorizedGraphQLErrors(
  errors: readonly { message?: string }[] | undefined,
): boolean {
  if (!errors?.length) return false;
  return errors.some((error) => {
    const message = error.message ?? '';
    if (/\bUnauthorizedException\b/i.test(message)) return true;
    const firstLine = message.split(/\r?\n/, 1)[0] ?? '';
    return /\bUnauthorized\b/i.test(firstLine);
  });
}

/** Mirrors the JWT access token into Suwayomi's cookie so <img> requests authenticate. */
export function syncAuthCookie(token: string | null): void {
  if (typeof document === 'undefined') return;
  const secure = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
  if (token) {
    document.cookie = `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/api; SameSite=Lax${secure}`;
  } else {
    document.cookie = `${AUTH_COOKIE_NAME}=; Path=/api; Max-Age=0; SameSite=Lax${secure}`;
  }
}

/** Decodes a JWT's `exp` claim in milliseconds, or null if malformed / missing. */
export function jwtExpiryMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2 || !parts[1]) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload: unknown = JSON.parse(atob(padded));
    if (typeof payload !== 'object' || payload === null || !('exp' in payload)) return null;
    const exp: unknown = payload.exp;
    return typeof exp === 'number' && Number.isFinite(exp) ? exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isTokenStale(token: string, skewMs = 60_000): boolean {
  const expiry = jwtExpiryMs(token);
  if (expiry === null) return false;
  return expiry <= Date.now() + skewMs;
}

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  authRequired: boolean;
  setTokens: (accessToken: string, refreshToken: string) => void;
  setAccessToken: (accessToken: string) => void;
  setAuthRequired: (required: boolean) => void;
  clearAuth: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      authRequired: false,
      setTokens: (accessToken, refreshToken) => {
        syncAuthCookie(accessToken);
        set({ accessToken, refreshToken, authRequired: false });
      },
      setAccessToken: (accessToken) => {
        syncAuthCookie(accessToken);
        set({ accessToken, authRequired: false });
      },
      setAuthRequired: (authRequired) => set({ authRequired }),
      clearAuth: () => {
        syncAuthCookie(null);
        set({ accessToken: null, refreshToken: null });
      },
    }),
    {
      name: 'lector.auth',
      version: 1,
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
      }),
      onRehydrateStorage: () => (state) => {
        if (state?.accessToken) {
          syncAuthCookie(state.accessToken);
        }
      },
    },
  ),
);

interface RawGraphQLResponse<TData> {
  data?: TData | null;
  errors?: Array<{ message?: string }>;
}

let inFlightRefresh: Promise<string | null> | null = null;

/**
 * Exchanges the stored refresh token for a fresh access token. Deduplicated so parallel
 * 401s trigger only one refresh request. Transient network errors preserve the stored
 * refresh token so the user isn't logged out while offline.
 */
export function refreshAccessToken(): Promise<string | null> {
  if (inFlightRefresh) return inFlightRefresh;

  inFlightRefresh = (async () => {
    const { refreshToken, setAccessToken, clearAuth, setAuthRequired } = useAuthStore.getState();
    if (!refreshToken) {
      setAuthRequired(true);
      return null;
    }

    let response: Response;
    try {
      response = await fetch(GRAPHQL_ENDPOINT, {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/graphql-response+json, application/json',
        },
        body: JSON.stringify({
          query: RefreshTokenDocument.toString(),
          variables: { refreshToken },
        }),
      });
    } catch {
      return null;
    }

    if (response.status === 401 || response.status === 403) {
      clearAuth();
      setAuthRequired(true);
      return null;
    }

    let body: RawGraphQLResponse<{ refreshToken?: { accessToken?: string } }>;
    try {
      body = (await response.json()) as RawGraphQLResponse<{ refreshToken?: { accessToken?: string } }>;
    } catch {
      return null;
    }

    const nextToken = body.data?.refreshToken?.accessToken;
    if (body.errors?.length || !response.ok || !nextToken) {
      clearAuth();
      setAuthRequired(true);
      return null;
    }

    setAccessToken(nextToken);
    return nextToken;
  })().finally(() => {
    inFlightRefresh = null;
  });

  return inFlightRefresh;
}

async function requestLoginTokens(
  username: string,
  password: string,
  invalidMessage: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  let response: Response;
  try {
    response = await fetch(GRAPHQL_ENDPOINT, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/graphql-response+json, application/json',
      },
      body: JSON.stringify({
        query: LoginDocument.toString(),
        variables: { username, password },
      }),
    });
  } catch {
    throw new Error('No se pudo conectar con el servidor.');
  }

  if (response.status === 401 || response.status === 403) {
    throw new Error(invalidMessage);
  }
  // Rate limit on login attempts (see infra/caddy/Caddyfile).
  if (response.status === 429) {
    throw new Error('Demasiados intentos. Espera unos minutos y vuelve a probar.');
  }

  let body: RawGraphQLResponse<{ login?: { accessToken?: string; refreshToken?: string } }>;
  try {
    body = (await response.json()) as RawGraphQLResponse<{
      login?: { accessToken?: string; refreshToken?: string };
    }>;
  } catch {
    throw new Error(`Error al iniciar sesión (HTTP ${response.status}).`);
  }

  if (body.errors?.length) {
    throw new Error(invalidMessage);
  }

  const tokens = body.data?.login;
  if (!response.ok || !tokens?.accessToken || !tokens.refreshToken) {
    throw new Error('No se pudo iniciar sesión. Comprueba tus credenciales.');
  }

  return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken };
}

/** Verifies credentials without overwriting the currently stored JWT pair. */
export async function verifyCredentials(username: string, password: string): Promise<void> {
  await requestLoginTokens(username, password, 'La contraseña actual no es correcta.');
}

/** Authenticates against Suwayomi `UI_LOGIN` and persists the JWT pair + cookie. */
export async function loginWithCredentials(username: string, password: string): Promise<void> {
  const tokens = await requestLoginTokens(username, password, 'Usuario o contraseña incorrectos.');
  useAuthStore.getState().setTokens(tokens.accessToken, tokens.refreshToken);
}
