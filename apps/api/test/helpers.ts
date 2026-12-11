import type { Express } from 'express';
import request from 'supertest';
import { createApp } from '../src/app';
import { createDatabase, type Db } from '../src/db/client';
import { seedDatabase } from '../src/db/seed-db';
import type { Env } from '../src/env';
import { parseEnv } from '../src/env';
import { createLogger } from '../src/lib/logger';
import type { RateLimits } from '../src/lib/rate-limit';
import type {
  Notifier,
  OrderConfirmationMessage,
  PasswordResetMessage,
} from '../src/services/notify';
import type { MediaLookup } from '../src/services/media';
import type { GoogleAuth } from '../src/services/google';
import type { OtpSender } from '../src/services/otp';
import type { PaymentProvider } from '../src/services/payments';
import type { PincodeLookup } from '../src/services/pincode';
import { createSettingsService, type SettingsService } from '../src/services/settings';
import type { StorefrontRefresher } from '../src/services/storefront-refresh';
import { settings as settingsTable } from '../src/db/schema';
import { DEFAULT_CHECKOUT_SETTINGS, type AuthSettings, type CheckoutSettings } from '@bb/shared';
import { eq } from 'drizzle-orm';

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
  // No network in tests: the pincode lookup is injected where a test needs it.
  PINCODE_LOOKUP_URL: '',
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
  quote: { windowMs: 60_000, limit: 10_000 },
  checkout: { windowMs: 60_000, limit: 10_000 },
  reviews: { windowMs: 60_000, limit: 10_000 },
  loginEmail: { windowMs: 60_000, limit: 10_000 },
  adminLoginEmail: { windowMs: 60_000, limit: 10_000 },
  forgotEmail: { windowMs: 60_000, limit: 10_000 },
  media: { windowMs: 60_000, limit: 10_000 },
};

export interface TestApi {
  app: Express;
  db: Db;
  env: Env;
  /** Password-reset messages "sent" by the app. */
  sent: PasswordResetMessage[];
  /** Order confirmations "sent" by the app. */
  confirmations: OrderConfirmationMessage[];
  settings: SettingsService;
  /** Writes checkout settings (merged into the defaults) and clears the 10 s cache. */
  setCheckout: (patch: Partial<CheckoutSettings>) => Promise<void>;
  /** Switches customer sign-in methods (tests start with all three on). */
  setAuth: (value: AuthSettings) => Promise<void>;
  /** Phone codes "sent" by the app, newest last. */
  codes: { phone: string; code: string }[];
  close: () => Promise<void>;
}

/** A fresh in-memory database (migrated + seeded) and an app wired to it. */
export async function createTestApi(
  options: {
    rateLimits?: RateLimits;
    seed?: boolean;
    payments?: PaymentProvider;
    pincode?: PincodeLookup;
    now?: () => Date;
    env?: Record<string, string | undefined>;
    mediaLookup?: MediaLookup;
    /** Default: a storefront that always refreshes (no network in tests). */
    storefront?: StorefrontRefresher;
    /** Default: Google sign-in not configured. */
    google?: GoogleAuth | null;
  } = {},
): Promise<TestApi> {
  const env = testEnv(options.env);
  const database = createDatabase('pglite:memory');
  await database.migrate();
  if (options.seed !== false) {
    await seedDatabase(database.db, { superAdmin: TEST_OWNER, demoCatalog: true });
  }
  const sent: PasswordResetMessage[] = [];
  const confirmations: OrderConfirmationMessage[] = [];
  const notifier: Notifier = {
    passwordReset: (m) => {
      sent.push(m);
      return Promise.resolve();
    },
    orderConfirmation: (m) => {
      confirmations.push(m);
      return Promise.resolve();
    },
  };
  const settings = createSettingsService(database.db);
  const codes: { phone: string; code: string }[] = [];
  const otp: OtpSender = {
    name: 'whatsapp',
    send: (phone, code) => {
      codes.push({ phone, code });
      return Promise.resolve();
    },
  };
  const setAuth = async (value: AuthSettings) => {
    await database.db.update(settingsTable).set({ auth: value }).where(eq(settingsTable.id, 1));
    settings.clearCache();
  };
  if (options.seed !== false) {
    // Every way in is on for the tests; each test switches off what it checks.
    await setAuth({ emailPassword: true, google: true, phoneOtp: true });
  }
  const app = createApp({
    env,
    logger: createLogger(env),
    db: database.db,
    notifier,
    settings,
    rateLimits: options.rateLimits ?? RELAXED_LIMITS,
    ...(options.payments ? { payments: options.payments } : {}),
    ...(options.pincode ? { pincode: options.pincode } : {}),
    ...(options.now ? { now: options.now } : {}),
    ...(options.mediaLookup ? { mediaLookup: options.mediaLookup } : {}),
    storefront: options.storefront ?? { refreshContent: () => Promise.resolve({ ok: true }) },
    google: options.google ?? null,
    otp,
  });
  const setCheckout = async (patch: Partial<CheckoutSettings>) => {
    await database.db
      .update(settingsTable)
      .set({ checkout: { ...DEFAULT_CHECKOUT_SETTINGS, ...patch } })
      .where(eq(settingsTable.id, 1));
    settings.clearCache();
  };
  return {
    app,
    db: database.db,
    env,
    sent,
    confirmations,
    settings,
    setCheckout,
    setAuth,
    codes,
    close: database.close,
  };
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

let shopperSeq = 0;

/** A newly registered, signed-in customer (checkout and the wishlist need an account). */
export async function shopper(app: Express, label = 'shopper') {
  shopperSeq += 1;
  const c = client(app);
  const email = `${label}.${shopperSeq}.${Date.now().toString(36)}@example.com`;
  const res = await c.post('/api/auth/register', {
    name: label,
    email,
    password: 'shopper-password-1',
  });
  if (res.status !== 201) throw new Error(`shopper sign-up failed: ${res.status}`);
  return Object.assign(c, { email, id: userOf(res).id });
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
