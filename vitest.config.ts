import { defineConfig } from 'vitest/config'
import path from 'node:path'

/**
 * Unit tests only. The Playwright specs under tests/e2e are driven by
 * `playwright.config.ts`; picking them up here makes `npm test` fail on
 * Playwright's own `test.describe` rather than on anything real.
 */
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, '.') },
  },
  /* tsconfig says "preserve" because Next compiles JSX itself; a test
     that renders a component needs it compiled here instead. */
  esbuild: { jsx: 'automatic' },
})
