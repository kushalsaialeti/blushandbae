import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
    environment: 'node',
    // Each suite starts its own in-memory Postgres (PGlite), migrates and seeds it; with every
    // suite starting at once on a busy machine that can take longer than the 10 s default.
    hookTimeout: 30_000,
    testTimeout: 15_000,
  },
});
