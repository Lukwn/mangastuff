import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Generates favicon, apple-touch and maskable PWA icons from a single SVG at build time.
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    // Full-bleed ink + obi icon already keeps the kanji inside the maskable safe zone.
    transparent: { ...minimal2023Preset.transparent, padding: 0 },
    maskable: { ...minimal2023Preset.maskable, padding: 0, resizeOptions: { background: '#0b0b0b' } },
    apple: { ...minimal2023Preset.apple, padding: 0, resizeOptions: { background: '#0b0b0b' } },
  },
  images: ['public/icon.svg'],
});
