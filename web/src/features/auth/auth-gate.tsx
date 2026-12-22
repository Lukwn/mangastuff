import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { ErrorText, LoadingText } from '../../components/feedback';
import { buttonClass } from '../../components/styles';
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
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4">
        <img src="/icon.svg" alt="" className="size-14" />
        <LoadingText>Comprobando sesión…</LoadingText>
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
    <div className="relative isolate flex min-h-dvh flex-col justify-center overflow-hidden px-6 py-10">
      {/* The app's disc as a printed sun, dissolving into the page. */}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-[62dvh] overflow-hidden">
        <div className="halftone absolute inset-x-0 top-0 h-80 overflow-hidden">
          <div className="absolute top-[-32rem] left-1/2 size-[52rem] -translate-x-1/2 rounded-full bg-linear-to-b from-accent to-[#4038c9]" />
        </div>
      </div>
      <div className="mx-auto w-full max-w-sm">
        <img src="/icon.svg" alt="" className="mb-5 size-20" />
        <h1 className="text-5xl font-extrabold tracking-tight">Lector</h1>
        <p className="mt-2 text-muted">Inicia sesión para acceder a tu biblioteca.</p>

        <form onSubmit={(event) => void onSubmit(event)} className="mt-8 space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-soft">Usuario</span>
            <input
              type="text"
              required
              autoComplete="username"
              autoCapitalize="none"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="field h-12"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-soft">Contraseña</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="field h-12"
            />
          </label>

          {error && <ErrorText>{error}</ErrorText>}

          <button type="submit" disabled={submitting} className={buttonClass('primary', 'lg', 'w-full')}>
            {submitting ? 'Entrando…' : 'Iniciar sesión'}
          </button>
        </form>
      </div>
    </div>
  );
}
