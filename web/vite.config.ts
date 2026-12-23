import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { type ManifestOptions, VitePWA } from 'vite-plugin-pwa';
import { accentIcons } from './accent-icons.ts';

// Dev only: where the Vite proxy forwards /api. In production Caddy does this.
const suwayomiUrl = process.env.SUWAYOMI_URL ?? 'http://localhost:4567';
// The storage service of the clippings.
const clipsUrl = process.env.CLIPS_URL ?? 'http://localhost:4568';

// Same origin in dev and prod: no CORS, image URLs from the API work as-is. The first match wins.
const proxy = {
  '/api/clips': { target: clipsUrl, changeOrigin: true },
  '/api': { target: suwayomiUrl, changeOrigin: true, ws: true },
};

// Shared with the per-accent manifests.
const manifest: Partial<ManifestOptions> = {
  name: 'Mangastuff',
  short_name: 'Mangastuff',
  description: 'Lector de manga privado sobre Suwayomi',
  lang: 'es',
  display: 'standalone',
  orientation: 'any',
  background_color: '#0b0b0b',
  theme_color: '#0b0b0b',
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    accentIcons(manifest),
    VitePWA({
      registerType: 'prompt',
      // Icons + <link> tags generated from public/icon.svg (see pwa-assets.config.ts).
      pwaAssets: { config: true, overrideManifestIcons: true },
      manifest,
      workbox: {
        // App shell only. API responses and page images are never precached here.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  server: { proxy },
  preview: { proxy },
});
