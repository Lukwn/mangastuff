import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { syncPendingProgress } from './pending-progress';

/** Retries unsent progress on start (and after signing in), back online and back to the tab. */
export function PendingProgressSync() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const sync = () => void syncPendingProgress(queryClient);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') sync();
    };
    sync();
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [queryClient]);
  return null;
}
