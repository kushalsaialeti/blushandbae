import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node20',
  outDir: 'dist',
  sourcemap: true,
  clean: true,
  // @bb/shared ships TypeScript source; bundle it so production runs plain Node.
  noExternal: ['@bb/shared'],
});
