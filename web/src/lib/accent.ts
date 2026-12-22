import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { ACCENTS, type AccentId, accentIcon, accentManifest, DEFAULT_ACCENT, isAccentId } from './accents';

const STORAGE_KEY = 'lector.accent';

interface AccentState {
  accent: AccentId;
  setAccent: (accent: AccentId) => void;
}

/** The accent colour chosen on this device. */
export const useAccentStore = create<AccentState>()(
  persist(
    (set) => ({
      accent: DEFAULT_ACCENT,
      setAccent: (accent) => set({ accent }),
    }),
    {
      name: STORAGE_KEY,
      version: 1,
      merge: (persisted, current) => {
        const stored = (persisted as Partial<AccentState> | undefined)?.accent;
        return { ...current, accent: isAccentId(stored) ? stored : DEFAULT_ACCENT };
      },
    },
  ),
);

/** Points the link somewhere else, or back where it was with `null`. */
function swapHref(link: HTMLLinkElement, href: string | null) {
  const original = link.dataset.defaultHref ?? link.getAttribute('href');
  if (original === null) return;
  link.dataset.defaultHref = original;
  link.setAttribute('href', href ?? original);
}

/** Paints the page, the tab icon and the installable app with the accent. */
export function applyAccent(id: AccentId) {
  const isDefault = id === DEFAULT_ACCENT;
  const color = ACCENTS.find((accent) => accent.id === id)?.color;
  const { style } = document.documentElement;
  if (isDefault || !color) style.removeProperty('--color-obi');
  else style.setProperty('--color-obi', color);

  // The links come from vite-plugin-pwa and may be missing (dev).
  for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')) {
    swapHref(link, isDefault ? null : accentIcon(id));
  }
  for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="manifest"]')) {
    swapHref(link, isDefault ? null : accentManifest(id));
  }
}

applyAccent(useAccentStore.getState().accent);
useAccentStore.subscribe((state) => applyAccent(state.accent));

// Changes made in other tabs.
window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY) void useAccentStore.persist.rehydrate();
});
