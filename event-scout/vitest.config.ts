import { defineConfig } from 'vitest/config';

// Node by default; tests that need window/localStorage opt in with a
// `// @vitest-environment jsdom` docblock.
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
  },
});
