import { defineConfig, devices } from '@playwright/test';

const isCI = process.env.CI === 'true';

/**
 * e2e runs its own API (:4100) and web (:3100) servers, so it never reuses or disturbs a running
 * `pnpm dev` (:4000/:3000): its own embedded database, its own Next.js build folder, the mock
 * payment provider and the test hooks.
 */
export const E2E_API_PORT = 4100;
export const E2E_WEB_PORT = 3100;
const webOrigin = `http://localhost:${E2E_WEB_PORT}`;
const apiOrigin = `http://localhost:${E2E_API_PORT}`;

/** Shared by both e2e servers: the API tells the storefront to refresh after a publish. */
const internalSecret = 'e2e-internal-secret-000000000000000000000';

const inherited = Object.fromEntries(
  Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined),
);

// Throwaway values so e2e runs without a local .env. These win over the shell and over .env
// (the API's .env loader never overrides variables that are already set).
const apiEnv: Record<string, string> = {
  ...inherited,
  NODE_ENV: 'development',
  PORT: String(E2E_API_PORT),
  DATABASE_URL: 'pglite:./.data/pglite-e2e',
  WEB_ORIGIN: webOrigin,
  JWT_ACCESS_SECRET: 'e2e-access-secret-00000000000000000000',
  JWT_REFRESH_SECRET: 'e2e-refresh-secret-0000000000000000000',
  ADMIN_JWT_ACCESS_SECRET: 'e2e-admin-access-secret-00000000000000',
  ADMIN_JWT_REFRESH_SECRET: 'e2e-admin-refresh-secret-0000000000000',
  ORDER_TOKEN_SECRET: 'e2e-order-token-secret-000000000000000',
  PAYMENT_PROVIDER: 'mock',
  PINCODE_LOOKUP_URL: '',
  E2E_TEST_HOOKS: 'true',
  // No owner from your .env in the e2e database (the reset hook makes an e2e team member).
  SUPER_ADMIN_EMAIL: '',
  SUPER_ADMIN_PASSWORD: '',
  // Never your real Cloudinary account: the tests use public demo links and a stand-in lookup.
  CLOUDINARY_CLOUD_NAME: '',
  CLOUDINARY_API_KEY: '',
  CLOUDINARY_API_SECRET: '',
  EMAIL_PROVIDER: 'console',
  LOG_LEVEL: 'warn',
  INTERNAL_API_SECRET: internalSecret,
};

const webEnv: Record<string, string> = {
  ...inherited,
  API_URL: apiOrigin,
  INTERNAL_API_SECRET: internalSecret,
  CLOUDINARY_CLOUD_NAME: '',
  // Locally a second `next dev` needs its own folder; CI serves the normal production build.
  ...(isCI ? {} : { NEXT_DIST_DIR: '.next-e2e' }),
};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // Traces are recorded on failure; with infinite brand animations (marquee, floats) more than
  // two parallel traced workers starve page loads on dev machines. CI runners have 2 cores.
  workers: 2,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: webOrigin,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /global\.setup\.ts/ },
    {
      name: 'desktop',
      dependencies: ['setup'],
      testIgnore: /(cod-rules|admin|admin-shell|cms|media|catalogue|preview)\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile',
      dependencies: ['setup'],
      testIgnore: /(cod-rules|admin|admin-shell|cms|media|catalogue|preview)\.spec\.ts/,
      use: { ...devices['Pixel 7'] },
    },
    {
      // Changes store-wide settings and the admin team, so it runs alone, after everything else.
      name: 'serial',
      testMatch: /(cod-rules|admin|admin-shell|cms|media|catalogue|preview)\.spec\.ts/,
      dependencies: ['desktop', 'mobile'],
      fullyParallel: false,
      workers: 1,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: [
    {
      // Seed first (idempotent) so the storefront tests have the demo catalogue; the embedded
      // database takes one process at a time, so this must finish before the API starts.
      command: 'pnpm --filter @bb/api db:seed && pnpm --filter @bb/api ' + (isCI ? 'start' : 'dev'),
      url: `${apiOrigin}/api/health`,
      env: apiEnv,
      reuseExistingServer: !isCI,
      timeout: 90_000,
    },
    {
      command: isCI
        ? `pnpm --filter @bb/web exec next start --port ${E2E_WEB_PORT}`
        : `pnpm --filter @bb/web exec next dev --port ${E2E_WEB_PORT}`,
      // Readiness waits for a real page so dev-mode compilation finishes before tests start.
      url: `${webOrigin}/styleguide`,
      env: webEnv,
      reuseExistingServer: !isCI,
      timeout: 180_000,
    },
  ],
});
