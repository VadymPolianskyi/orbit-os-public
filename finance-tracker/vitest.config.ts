import { defineConfig } from 'vitest/config';

// Pure selector/util tests run in node (fast, no DOM). Anything that needs
// window/localStorage (Zustand persist stores, migrations) opts into jsdom
// per file with a `// @vitest-environment jsdom` docblock.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts'],
  },
});
