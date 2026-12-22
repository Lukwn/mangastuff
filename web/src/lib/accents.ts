// Pure data: vite.config.ts imports it too, so no browser or React code here.
// The Android app offers the same palette, in the same order.

export const ACCENTS = [
  { id: 'yellow', name: 'Amarillo', color: '#ffd21f' },
  { id: 'orange', name: 'Naranja', color: '#ff9226' },
  { id: 'red', name: 'Rojo', color: '#ff5747' },
  { id: 'pink', name: 'Rosa', color: '#ff7ab8' },
  { id: 'purple', name: 'Morado', color: '#b794ff' },
  { id: 'blue', name: 'Azul', color: '#5ab4ff' },
  { id: 'teal', name: 'Turquesa', color: '#2fe0c8' },
  { id: 'green', name: 'Verde', color: '#93e24b' },
] as const;

export type AccentId = (typeof ACCENTS)[number]['id'];

/** The one written in index.css and public/icon.svg. */
export const DEFAULT_ACCENT = 'yellow' satisfies AccentId;

export function isAccentId(value: unknown): value is AccentId {
  return ACCENTS.some((accent) => accent.id === value);
}

export function accentIcon(id: AccentId): string {
  return id === DEFAULT_ACCENT ? '/icon.svg' : `/icon-${id}.svg`;
}

export function accentManifest(id: AccentId): string {
  return id === DEFAULT_ACCENT ? '/manifest.webmanifest' : `/manifest-${id}.webmanifest`;
}
