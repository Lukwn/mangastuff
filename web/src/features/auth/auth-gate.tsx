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
import { useAccentStore } from '../../lib/accent';
import { accentIcon } from '../../lib/accents';
import { AuthField, AuthScreen } from './auth-screen';
import { redeemPurpose } from './redeem-link';
import { RedeemScreen } from './redeem-screen';

const REFRESH_SKEW_MS = 60_000;

/**
 * Keeps Suwayomi's JWT access token (and its mirrored cookie for <img> requests) fresh.
 * Shows LoginScreen only when Suwayomi rejects requests with 401 (AUTH_MODE=ui_login), and
 * RedeemScreen on the paths of invitation and password links.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const accent = useAccentStore((state) => state.accent);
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

  // With or without a session, and without waiting for it to be refreshed.
  const purpose = redeemPurpose(window.location.pathname);
  if (purpose) {
    return <RedeemScreen purpose={purpose} />;
  }

  if (authRequired) {
    return <LoginScreen />;
  }

  if (refreshing) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4">
        <img src={accentIcon(accent)} alt="" className="size-14" />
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
      // Nothing is mounted behind this screen, and the cache may be another account's.
      queryClient.clear();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthScreen title="Mangastuff" titleClass="text-[min(5.75rem,calc((100vw-3rem)/4.2))]" intro="Inicia sesión para acceder a tu biblioteca.">
      <form onSubmit={(event) => void onSubmit(event)} className="mt-8 space-y-4">
        <AuthField
          label="Usuario"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          value={username}
          onChange={setUsername}
        />
        <AuthField
          label="Contraseña"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
        />

        {error && <ErrorText>{error}</ErrorText>}

        <button type="submit" disabled={submitting} className={buttonClass('primary', 'lg', 'w-full')}>
          {submitting ? 'Entrando…' : 'Iniciar sesión'}
        </button>
      </form>
    </AuthScreen>
  );
}
