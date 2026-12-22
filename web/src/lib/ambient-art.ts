import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AmbientArtState {
  image: string | null;
}

/** Cover whose colours light the whole app: that of the last manga looked at. */
export const useAmbientArt = create<AmbientArtState>()(persist((): AmbientArtState => ({ image: null }), { name: 'lector.ambient-art' }));

/** The page is about this manga: from now on, its cover gives the light. */
export function useLightFrom(cover: string | null | undefined) {
  useEffect(() => {
    if (cover) useAmbientArt.setState({ image: cover });
  }, [cover]);
}
