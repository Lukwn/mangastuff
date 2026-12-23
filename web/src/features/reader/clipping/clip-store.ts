import type { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { NOTICE_MS } from '../../../components/notice';
import { useAuthStore } from '../../../lib/auth';
import { queryKeys } from '../../../lib/query-keys';
import { type NewClip, createClip } from '../../clips/clips-api';
import { cacheClip } from '../../clips/clips-queries';
import { encodeImage } from './cut-image';

export type ClipDetails = Omit<NewClip, 'image' | 'width' | 'height'>;

interface ClipSessionState {
  /** Cut in this session (failed uploads do not count). */
  count: number;
  saved: boolean;
  /** Uploads to try again. */
  failed: readonly (() => void)[];
  save: (queryClient: QueryClient, details: ClipDetails, canvas: HTMLCanvasElement) => void;
  retry: () => void;
  dismiss: () => void;
}

let noticeTimer: number | undefined;

/**
 * Uploads in the background. It lives outside the reader, so that a clipping is saved (and
 * reported) even after moving to another chapter.
 */
export const useClipSession = create<ClipSessionState>()((set, get) => {
  const upload = async (queryClient: QueryClient, details: ClipDetails, canvas: HTMLCanvasElement) => {
    set((state) => ({ count: state.count + 1 }));
    try {
      const clip = await createClip({ ...details, ...(await encodeImage(canvas)) });
      cacheClip(queryClient, clip);
      void queryClient.invalidateQueries({ queryKey: queryKeys.clips });
      set({ saved: true });
      window.clearTimeout(noticeTimer);
      noticeTimer = window.setTimeout(() => set({ saved: false }), NOTICE_MS);
    } catch (error) {
      console.warn('Failed to save a clipping', error);
      const again = () => void upload(queryClient, details, canvas);
      set((state) => ({ count: state.count - 1, saved: false, failed: [...state.failed, again] }));
    }
  };

  return {
    count: 0,
    saved: false,
    failed: [],
    save: (queryClient, details, canvas) => void upload(queryClient, details, canvas),
    retry: () => {
      const { failed } = get();
      set({ failed: [] });
      for (const again of failed) again();
    },
    dismiss: () => set({ saved: false, failed: [] }),
  };
});

// Another account must not receive what was waiting to be sent.
useAuthStore.subscribe((state, previous) => {
  if (previous.userId !== null && state.userId !== previous.userId) {
    useClipSession.setState({ count: 0, saved: false, failed: [] });
  }
});
