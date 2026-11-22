import { defineConfig, devices } from '@playwright/test';

const isCI = process.env.CI === 'true';

// Throwaway values so e2e runs without a local .env; anything set in the environment wins.
// The API always runs in development mode for e2e so the mock payment provider is allowed.
const apiEnv: Record<string, string> = {
  PORT: '4000',
  // e2e gets its own embedded database so it never touches your dev data.
  DATABASE_URL: 'pglite:./.data/pglite-e2e',
  WEB_ORIGIN: 'http://localhost:3000',
  JWT_ACCESS_SECRET: 'e2e-access-secret-00000000000000000000',
  JWT_REFRESH_SECRET: 'e2e-refresh-secret-0000000000000000000',
  ADMIN_JWT_ACCESS_SECRET: 'e2e-admin-access-secret-00000000000000',
  ADMIN_JWT_REFRESH_SECRET: 'e2e-admin-refresh-secret-0000000000000',
  ORDER_TOKEN_SECRET: 'e2e-order-token-secret-000000000000000',
  ...Object.fromEntries(
    Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined),
  ),
  NODE_ENV: 'development',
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
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'pnpm --filter @bb/api ' + (isCI ? 'start' : 'dev'),
      url: 'http://localhost:4000/api/health',
      env: apiEnv,
      reuseExistingServer: !isCI,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @bb/web ' + (isCI ? 'start' : 'dev'),
      // Readiness waits for a real page so dev-mode compilation finishes before tests start.
      url: 'http://localhost:3000/styleguide',
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
  ],
});
