import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts: tests need neither Tailwind nor the PWA build.
export default defineConfig({
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.{ts,tsx}'],
    // CSS is emptied in tests, except where one reads the stylesheet as text.
    css: { include: [/index\.css/] },
    restoreMocks: true,
  },
});
