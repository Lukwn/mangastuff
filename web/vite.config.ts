import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Dev only: where the Vite proxy forwards /api. In production Caddy does this.
const suwayomiUrl = process.env.SUWAYOMI_URL ?? 'http://localhost:4567';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Icons + <link> tags generated from public/icon.svg (see pwa-assets.config.ts).
      pwaAssets: { config: true, overrideManifestIcons: true },
      manifest: {
        name: 'Lector de manga',
        short_name: 'Lector',
        description: 'Lector de manga privado sobre Suwayomi',
        lang: 'es',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0b0b0b',
        theme_color: '#0b0b0b',
      },
      workbox: {
        // App shell only. API responses and page images are never precached here.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  server: {
    proxy: {
      // Same origin in dev and prod: no CORS, image URLs from the API work as-is.
      '/api': { target: suwayomiUrl, changeOrigin: true, ws: true },
    },
  },
  preview: {
    proxy: {
      '/api': { target: suwayomiUrl, changeOrigin: true, ws: true },
    },
  },
});
