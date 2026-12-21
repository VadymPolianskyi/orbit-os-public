import { defineConfig } from 'vitest/config';

// Own config so vitest doesn't pick up the frontend's ../vitest.config.ts.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['**/*.test.js'],
    exclude: ['node_modules/**'],
  },
});
