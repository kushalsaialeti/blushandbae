import type { Express } from 'express';
import request from 'supertest';
import { createApp } from '../src/app';
import { createDatabase, type Db } from '../src/db/client';
import { seedDatabase } from '../src/db/seed-db';
import type { Env } from '../src/env';
import { parseEnv } from '../src/env';
import { createLogger } from '../src/lib/logger';
import type { RateLimits } from '../src/lib/rate-limit';
import type { Notifier, PasswordResetMessage } from '../src/services/notify';

/** A complete, valid environment for tests. Secrets are throwaway test values. */
export const TEST_ENV_SOURCE: Record<string, string> = {
  NODE_ENV: 'test',
  PORT: '4100',
  DATABASE_URL: 'pglite:memory',
  WEB_ORIGIN: 'http://localhost:3000',
  JWT_ACCESS_SECRET: 'test-access-secret-0000000000000000000',
  JWT_REFRESH_SECRET: 'test-refresh-secret-000000000000000000',
  ADMIN_JWT_ACCESS_SECRET: 'test-admin-access-secret-0000000000000',
  ADMIN_JWT_REFRESH_SECRET: 'test-admin-refresh-secret-000000000000',
  ORDER_TOKEN_SECRET: 'test-order-token-secret-00000000000000',
};

export function testEnv(overrides: Record<string, string | undefined> = {}): Env {
  return parseEnv({ ...TEST_ENV_SOURCE, ...overrides });
}

export const TEST_OWNER = {
  email: 'owner@blushandbae.test',
  password: 'owner-password-123',
  name: 'owner',
};

export const RELAXED_LIMITS: RateLimits = {
  auth: { windowMs: 60_000, limit: 10_000 },
  catalog: { windowMs: 60_000, limit: 10_000 },
};

export interface TestApi {
  app: Express;
  db: Db;
  env: Env;
  /** Password-reset messages "sent" by the app. */
  sent: PasswordResetMessage[];
  close: () => Promise<void>;
}

/** A fresh in-memory database (migrated + seeded) and an app wired to it. */
export async function createTestApi(
  options: { rateLimits?: RateLimits; seed?: boolean } = {},
): Promise<TestApi> {
  const env = testEnv();
  const database = createDatabase('pglite:memory');
  await database.migrate();
  if (options.seed !== false) {
    await seedDatabase(database.db, { superAdmin: TEST_OWNER, demoCatalog: true });
  }
  const sent: PasswordResetMessage[] = [];
  const notifier: Notifier = {
    passwordReset: (m) => {
      sent.push(m);
      return Promise.resolve();
    },
  };
  const app = createApp({
    env,
    logger: createLogger(env),
    db: database.db,
    notifier,
    rateLimits: options.rateLimits ?? RELAXED_LIMITS,
  });
  return { app, db: database.db, env, sent, close: database.close };
}

/** A cookie-keeping client that sends the CSRF header on writes. */
export function client(app: Express) {
  const agent = request.agent(app);
  return {
    agent,
    get: (url: string) => agent.get(url),
    post: (url: string, body: object = {}) => agent.post(url).set('x-bb-client', 'web').send(body),
  };
}

/** Parses Set-Cookie headers into name → attributes (lower-cased keys). */
export function cookiesOf(res: { headers: Record<string, unknown> }): Map<string, string> {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw.filter((c): c is string => typeof c === 'string') : [];
  return new Map(list.map((c) => [c.split('=')[0] ?? '', c]));
}

// ---------- typed views of JSON responses (supertest types bodies as `any`) ----------

export interface ErrorBody {
  error: { code: string; message: string; fields?: Record<string, string[]> };
}

interface UserBody {
  user: { id: string; email: string; name: string; phone: string | null };
}

interface AdminBody {
  admin: { id: string; email: string; name: string; role: string; permissions: string[] };
}

export const errorOf = (res: { body: unknown }): ErrorBody['error'] =>
  (res.body as ErrorBody).error;
export const userOf = (res: { body: unknown }): UserBody['user'] => (res.body as UserBody).user;
export const adminOf = (res: { body: unknown }): AdminBody['admin'] =>
  (res.body as AdminBody).admin;
