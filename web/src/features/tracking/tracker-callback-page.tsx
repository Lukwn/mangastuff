import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { LoadingText } from '../../components/feedback';
import { LoginTrackerOAuthDocument } from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';
import { callbackTrackerId } from './tracking-utils';

/**
 * The site's permission page comes back here with a code. Suwayomi exchanges it, and the
 * address (which carries the code) is replaced so it does not stay in the history.
 */
export function TrackerCallbackPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // The code works only once: StrictMode must not send it twice.
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const callbackUrl = window.location.href;
    const trackerId = callbackTrackerId(new URL(callbackUrl));
    const connect = async () => {
      if (trackerId === null) throw new Error('la respuesta de la web no es válida.');
      const { loginTrackerOAuth } = await execute(LoginTrackerOAuthDocument, { trackerId, callbackUrl });
      if (!loginTrackerOAuth.isLoggedIn) throw new Error('la web no dio permiso.');
    };
    void connect()
      .then(() => null)
      .catch((error: unknown) => ({ trackerError: error instanceof Error ? error.message : 'error desconocido' }))
      .then(async (state) => {
        await queryClient.invalidateQueries({ queryKey: queryKeys.trackers });
        await navigate('/tracking', { replace: true, state });
      });
  }, [navigate, queryClient]);

  return (
    <div className="flex justify-center py-20">
      <LoadingText>Conectando tu cuenta…</LoadingText>
    </div>
  );
}
