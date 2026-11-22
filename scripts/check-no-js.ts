/**
 * Rule 1 guard: no JavaScript source files anywhere in the repo.
 * The only allowed exception is apps/web/postcss.config.mjs (Tailwind v4 requires it).
 * Run with plain Node (>= 22.18 strips types natively): `node scripts/check-no-js.ts`.
 */
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.cwd();
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.next-e2e',
  'dist',
  'out',
  'coverage',
  'playwright-report',
  'test-results',
  'blob-report',
  'docs',
  'Claude outputs',
]);
const JS_EXT = /\.(?:js|jsx|mjs|cjs)$/;
const ALLOWED = new Set(['apps/web/postcss.config.mjs']);

function walk(dir: string, found: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(join(dir, entry.name), found);
      continue;
    }
    const rel = relative(root, join(dir, entry.name)).split(sep).join('/');
    if (JS_EXT.test(entry.name) && !ALLOWED.has(rel)) found.push(rel);
  }
}

const offenders: string[] = [];
walk(root, offenders);

if (offenders.length > 0) {
  console.error('JavaScript source files are not allowed (rule 1). Convert these to TypeScript:');
  for (const file of offenders) console.error(`  - ${file}`);
  process.exit(1);
}
console.log('check-no-js: no JavaScript source files found.');
