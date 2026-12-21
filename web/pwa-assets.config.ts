import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Generates favicon, apple-touch and maskable PWA icons from a single SVG at build time.
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    // Match the icon charcoal background behind maskable/apple icons.
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: '#111118' } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#111118' } },
  },
  images: ['public/icon.svg'],
});
