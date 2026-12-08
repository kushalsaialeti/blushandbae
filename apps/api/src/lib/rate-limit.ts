import { createHash, timingSafeEqual } from 'node:crypto';
import { lte, sql } from 'drizzle-orm';
import type { Request, RequestHandler } from 'express';
import { rateLimit, type IncrementResponse, type Store } from 'express-rate-limit';
import type { Db } from '../db/client';
import { rateLimits } from '../db/schema';
import type { ApiErrorBody } from './http';

export interface LimitConfig {
  windowMs: number;
  limit: number;
}

/** Rate limits (section 12). Tests pass their own numbers through AppDeps. */
export interface RateLimits {
  /** Per IP: login, register, password reset, admin login, newsletter. */
  auth: LimitConfig;
  /** Per IP: public catalogue reads. */
  catalog: LimitConfig;
  /** Per IP: checkout quotes (re-run on every change, debounced 250 ms in the browser). */
  quote: LimitConfig;
  /** Per IP: placing orders, payment verify / retry, and order lookup by number + phone. */
  checkout: LimitConfig;
  /** Per IP: writing reviews. */
  reviews: LimitConfig;
  /** Per email, failed attempts only: customer sign-in. Holds even when IPs rotate. */
  loginEmail: LimitConfig;
  /** Per email, failed attempts only: admin sign-in. */
  adminLoginEmail: LimitConfig;
  /** Per email: "forgot password" requests (also stops reset-email flooding). */
  forgotEmail: LimitConfig;
  /** Per IP: registering uploads in the media library (each one asks Cloudinary). */
  media: LimitConfig;
}

export const DEFAULT_RATE_LIMITS: RateLimits = {
  auth: { windowMs: 15 * 60 * 1000, limit: 20 },
  catalog: { windowMs: 60 * 1000, limit: 300 },
  quote: { windowMs: 60 * 1000, limit: 120 },
  checkout: { windowMs: 10 * 60 * 1000, limit: 40 },
  reviews: { windowMs: 60 * 60 * 1000, limit: 10 },
  loginEmail: { windowMs: 15 * 60 * 1000, limit: 10 },
  adminLoginEmail: { windowMs: 15 * 60 * 1000, limit: 5 },
  forgotEmail: { windowMs: 60 * 60 * 1000, limit: 3 },
  media: { windowMs: 60 * 60 * 1000, limit: 300 },
};

/**
 * e2e only (E2E_TEST_HOOKS, refused in production): one machine signs up and pays many times a
 * minute, so the limits are lifted. The limits themselves are unit-tested.
 */
export const E2E_RATE_LIMITS: RateLimits = Object.fromEntries(
  Object.keys(DEFAULT_RATE_LIMITS).map((k) => [k, { windowMs: 60_000, limit: 100_000 }]),
) as unknown as RateLimits;

/**
 * Counters in Postgres (rate_limits), so every API instance shares them and a restart doesn't
 * reset them. One atomic upsert per hit: a window that has ended starts again at 1.
 */
export class PgRateLimitStore implements Store {
  windowMs = 60_000;
  readonly localKeys = false;

  constructor(
    private readonly db: Db,
    readonly prefix: string,
  ) {}

  init(options: { windowMs: number }): void {
    this.windowMs = options.windowMs;
  }

  async increment(key: string): Promise<IncrementResponse> {
    const now = new Date();
    const reset = new Date(now.getTime() + this.windowMs);
    const [row] = await this.db
      .insert(rateLimits)
      .values({ key: this.prefix + key, hits: 1, resetAt: reset })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          hits: sql`case when ${rateLimits.resetAt} <= ${now} then 1 else ${rateLimits.hits} + 1 end`,
          resetAt: sql`case when ${rateLimits.resetAt} <= ${now} then ${reset} else ${rateLimits.resetAt} end`,
        },
      })
      .returning({ hits: rateLimits.hits, resetAt: rateLimits.resetAt });
    return { totalHits: row?.hits ?? 1, resetTime: row?.resetAt ?? reset };
  }

  async decrement(key: string): Promise<void> {
    await this.db
      .update(rateLimits)
      .set({ hits: sql`greatest(${rateLimits.hits} - 1, 0)` })
      .where(sql`${rateLimits.key} = ${this.prefix + key}`);
  }

  async resetKey(key: string): Promise<void> {
    await this.db.delete(rateLimits).where(sql`${rateLimits.key} = ${this.prefix + key}`);
  }
}

/** Removes counters whose window ended (run by the server's minute sweep). */
export async function sweepRateLimits(db: Db, now: Date): Promise<void> {
  await db.delete(rateLimits).where(lte(rateLimits.resetAt, now));
}

/** sha256 of the normalised email in the request body ("" when absent): no email is stored. */
export function emailKey(req: Request): string {
  const body: unknown = req.body;
  const raw =
    typeof body === 'object' && body !== null && 'email' in body && typeof body.email === 'string'
      ? body.email.trim().toLowerCase()
      : '';
  return createHash('sha256').update(raw).digest('hex');
}

/**
 * True for the storefront's own server-side page renders, which all come from one IP and would
 * otherwise share one visitor's limit. They send `x-bb-internal: <INTERNAL_API_SECRET>`.
 */
export function isInternalRequest(req: Request, secret: string | undefined): boolean {
  if (!secret) return false;
  const given = req.get('x-bb-internal');
  if (!given) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(secret).digest();
  return timingSafeEqual(a, b);
}

export interface LimiterOptions {
  /** Shared Postgres counters under this name; omitted = in-memory (high-volume reads). */
  store?: { db: Db; name: string };
  /** Count per email in the body instead of per IP. */
  by?: 'ip' | 'email';
  /** Count only failed answers (4xx/5xx), e.g. wrong passwords. */
  failuresOnly?: boolean;
  /** Let requests carrying the internal secret through (server-side renders). */
  internalSecret?: string | undefined;
}

export function limiter(config: LimitConfig, options: LimiterOptions = {}): RequestHandler {
  return rateLimit({
    windowMs: config.windowMs,
    limit: config.limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...(options.store
      ? { store: new PgRateLimitStore(options.store.db, `${options.store.name}:`) }
      : {}),
    ...(options.by === 'email' ? { keyGenerator: emailKey } : {}),
    ...(options.failuresOnly ? { skipSuccessfulRequests: true } : {}),
    ...(options.internalSecret
      ? { skip: (req: Request) => isInternalRequest(req, options.internalSecret) }
      : {}),
    // A database hiccup must not take sign-in down: let the request through.
    passOnStoreError: true,
    handler: (_req, res) => {
      const body: ApiErrorBody = {
        error: {
          code: 'rate_limited',
          message: 'Too many attempts. Please wait a little and try again.',
        },
      };
      res.status(429).json(body);
    },
  });
}
