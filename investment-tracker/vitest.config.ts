import { defineConfig } from 'vitest/config';

// Default to the node environment; tests that need window/localStorage opt in
// with a `// @vitest-environment jsdom` docblock at the top of the file.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'vite-backup/**/*.test.ts'],
  },
});
