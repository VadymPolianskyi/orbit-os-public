import { defineConfig } from 'vitest/config';

// Default environment is node — tests that need window/localStorage opt in to
// jsdom with a `// @vitest-environment jsdom` docblock at the top of the file.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
