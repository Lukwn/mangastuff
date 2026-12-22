import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts: tests need neither Tailwind nor the PWA build.
export default defineConfig({
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
});
