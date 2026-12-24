import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  LoginDocument,
  RedeemRecoveryCodeDocument,
  RedeemRegistrationCodeDocument,
  RefreshTokenDocument,
} from '../graphql/generated/graphql';
import { forgetFrontBanner } from './front-banner';
import { decodeJwtPayload, tokenUserId } from './jwt';
import { forgetSharpestCovers } from './sharpest-cover';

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

/** A JWT's `exp` claim in milliseconds, or null if malformed / missing. */
export function jwtExpiryMs(token: string): number | null {
  const exp = decodeJwtPayload(token)?.exp;
  return typeof exp === 'number' && Number.isFinite(exp) ? exp * 1000 : null;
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
  /** The last account that signed in here; it stays after signing out. */
  userId: number | null;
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
      userId: null,
      setTokens: (accessToken, refreshToken) => {
        const state = useAuthStore.getState();
        // Sessions stored before `userId` existed still tell it in their token.
        const previous = state.userId ?? tokenUserId(state.accessToken);
        const userId = tokenUserId(accessToken);
        if (previous !== null && userId !== null && previous !== userId) forgetPersonalData();
        syncAuthCookie(accessToken);
        set({ accessToken, refreshToken, authRequired: false, userId: userId ?? previous });
      },
      setAccessToken: (accessToken) => {
        syncAuthCookie(accessToken);
        set({ accessToken, authRequired: false });
      },
      setAuthRequired: (authRequired) => set({ authRequired }),
      clearAuth: () => {
        syncAuthCookie(null);
        set((state) => ({
          accessToken: null,
          refreshToken: null,
          userId: state.userId ?? tokenUserId(state.accessToken),
        }));
      },
    }),
    {
      name: 'lector.auth',
      version: 1,
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        userId: state.userId,
      }),
      onRehydrateStorage: () => (state) => {
        if (state?.accessToken) {
          syncAuthCookie(state.accessToken);
        }
      },
    },
  ),
);

/** What the browser keeps about one account's reading. */
function forgetPersonalData(): void {
  localStorage.removeItem('lector.recommendations');
  // Unsent progress (features/reader/pending-progress.ts): never to another account.
  localStorage.removeItem('lector.pending-progress');
  forgetSharpestCovers();
  forgetFrontBanner();
}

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

    // Someone else signed in while this was on its way: their tokens are not ours to touch.
    const replaced = () => useAuthStore.getState().refreshToken !== refreshToken;
    if (replaced()) return useAuthStore.getState().accessToken;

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
    if (replaced()) return useAuthStore.getState().accessToken;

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

interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

/**
 * Sends one of the operations that hand out tokens (signing in or redeeming a code): without
 * Authorization, and with the same handling of network errors and Caddy's rate limit.
 */
async function requestTokens(
  document: { toString: () => string },
  variables: Record<string, string>,
  field: 'login' | 'redeemRegistrationCode' | 'redeemRecoveryCode',
  messages: {
    /** For the server's error, given its (multi-line) messages. */
    rejected: (errors: string) => string;
    failed: string;
  },
): Promise<TokenPair> {
  let response: Response;
  try {
    response = await fetch(GRAPHQL_ENDPOINT, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/graphql-response+json, application/json',
      },
      body: JSON.stringify({ query: document.toString(), variables }),
    });
  } catch {
    throw new Error('No se pudo conectar con el servidor.');
  }

  if (response.status === 401 || response.status === 403) {
    throw new Error(messages.rejected(''));
  }
  // Rate limit on login attempts (see infra/caddy/Caddyfile).
  if (response.status === 429) {
    throw new Error('Demasiados intentos. Espera unos minutos y vuelve a probar.');
  }

  let body: RawGraphQLResponse<Partial<Record<typeof field, Partial<TokenPair>>>>;
  try {
    body = (await response.json()) as typeof body;
  } catch {
    throw new Error(`${messages.failed} (HTTP ${response.status})`);
  }

  if (body.errors?.length) {
    throw new Error(messages.rejected(body.errors.map((error) => error.message ?? '').join('\n')));
  }

  const tokens = body.data?.[field];
  if (!response.ok || !tokens?.accessToken || !tokens.refreshToken) {
    throw new Error(messages.failed);
  }

  return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken };
}

function requestLoginTokens(username: string, password: string, invalidMessage: string): Promise<TokenPair> {
  return requestTokens(LoginDocument, { username, password }, 'login', {
    rejected: () => invalidMessage,
    failed: 'No se pudo iniciar sesión.',
  });
}

const REDEEM_MESSAGES = {
  rejected: (errors: string) => {
    if (errors.includes('Invalid or expired code')) return 'Este enlace ya no sirve. Pide otro.';
    if (errors.includes('Username already exists')) return 'Ese nombre ya está en uso.';
    return 'El servidor no ha aceptado los datos.';
  },
  failed: 'No se pudo completar. Prueba otra vez.',
};

function keepTokens({ accessToken, refreshToken }: TokenPair): void {
  useAuthStore.getState().setTokens(accessToken, refreshToken);
}

/** Verifies credentials without overwriting the currently stored JWT pair. */
export async function verifyCredentials(username: string, password: string): Promise<void> {
  await requestLoginTokens(username, password, 'La contraseña actual no es correcta.');
}

/** Authenticates against Suwayomi `UI_LOGIN` and persists the JWT pair + cookie. */
export async function loginWithCredentials(username: string, password: string): Promise<void> {
  keepTokens(await requestLoginTokens(username, password, 'Usuario o contraseña incorrectos.'));
}

/** Creates an account from an invitation and signs in with it. */
export async function redeemInvitation(code: string, username: string, password: string): Promise<void> {
  const variables = { code, username, password };
  keepTokens(await requestTokens(RedeemRegistrationCodeDocument, variables, 'redeemRegistrationCode', REDEEM_MESSAGES));
}

/** Sets a new password from a recovery code and signs in. */
export async function redeemRecovery(code: string, newPassword: string): Promise<void> {
  const variables = { code, newPassword };
  keepTokens(await requestTokens(RedeemRecoveryCodeDocument, variables, 'redeemRecoveryCode', REDEEM_MESSAGES));
}
