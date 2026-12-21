import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import {
  isTokenStale,
  jwtExpiryMs,
  loginWithCredentials,
  refreshAccessToken,
  useAuthStore,
} from '../../lib/auth';

const REFRESH_SKEW_MS = 60_000;

/**
 * Keeps Suwayomi's JWT access token (and its mirrored cookie for <img> requests) fresh.
 * Shows LoginScreen only when Suwayomi rejects requests with 401 (AUTH_MODE=ui_login).
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const refreshToken = useAuthStore((state) => state.refreshToken);
  const authRequired = useAuthStore((state) => state.authRequired);
  const [refreshing, setRefreshing] = useState(() => {
    const state = useAuthStore.getState();
    return Boolean(state.accessToken && state.refreshToken && isTokenStale(state.accessToken, 15_000));
  });

  // Refresh a stale token before mounting children so <img> requests carry a fresh cookie.
  useEffect(() => {
    if (!refreshing) return;
    let cancelled = false;
    void refreshAccessToken().finally(() => {
      if (!cancelled) setRefreshing(false);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshing]);

  // Proactive refresh shortly before the access token expires.
  useEffect(() => {
    if (!accessToken || !refreshToken) return;
    const expiry = jwtExpiryMs(accessToken);
    if (expiry === null) return;
    const delay = Math.max(expiry - Date.now() - REFRESH_SKEW_MS, 5_000);
    const timer = window.setTimeout(() => {
      void refreshAccessToken();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [accessToken, refreshToken]);

  // Refresh immediately when returning to the tab / reopening the PWA.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const state = useAuthStore.getState();
      if (!state.refreshToken) return;
      if (!state.accessToken || isTokenStale(state.accessToken, REFRESH_SKEW_MS)) {
        void refreshAccessToken();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  if (authRequired) {
    return <LoginScreen />;
  }

  if (refreshing) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#111118] px-4 text-sm text-neutral-400">
        <img src="/icon.svg" alt="" className="size-12 rounded-xl" />
        <span>Comprobando sesión…</span>
      </div>
    );
  }

  return children;
}

function LoginScreen() {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const user = username.trim();
    if (!user || !password || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await loginWithCredentials(user, password);
      await queryClient.invalidateQueries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#111118] px-4 py-8">
      <div className="w-full max-w-sm space-y-6 rounded-2xl border border-[#2B2B3F] bg-[#161621] p-6">
        <div className="flex flex-col items-center space-y-2 text-center">
          <img src="/icon.svg" alt="Lector Manga" className="size-16 rounded-2xl shadow-lg shadow-indigo-950/50" />
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-100">Lector</h1>
          <p className="text-sm text-neutral-400">Inicia sesión para acceder a tu biblioteca.</p>
        </div>

        <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-neutral-400">Usuario</span>
            <input
              type="text"
              required
              autoComplete="username"
              autoCapitalize="none"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="w-full rounded-lg border border-[#2B2B3F] bg-[#111118] px-3 py-2.5 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-indigo-400 focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-neutral-400">Contraseña</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-lg border border-[#2B2B3F] bg-[#111118] px-3 py-2.5 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-indigo-400 focus:outline-none"
            />
          </label>

          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-400 disabled:opacity-50"
          >
            {submitting ? 'Entrando…' : 'Iniciar sesión'}
          </button>
        </form>
      </div>
    </div>
  );
}
