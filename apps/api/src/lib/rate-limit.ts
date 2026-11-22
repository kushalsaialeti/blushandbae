import { rateLimit } from 'express-rate-limit';
import type { RequestHandler } from 'express';
import type { ApiErrorBody } from './http';

export interface LimitConfig {
  windowMs: number;
  limit: number;
}

/** Rate limits per IP (section 12). Tests pass their own numbers through AppDeps. */
export interface RateLimits {
  /** Login, register, password reset, admin login. */
  auth: LimitConfig;
  /** Public catalogue reads. */
  catalog: LimitConfig;
  /** Checkout quotes (re-run on every change, debounced 250 ms in the browser). */
  quote: LimitConfig;
  /** Placing orders, payment verify / retry, and order lookup by number + phone. */
  checkout: LimitConfig;
  /** Writing reviews. */
  reviews: LimitConfig;
}

export const DEFAULT_RATE_LIMITS: RateLimits = {
  auth: { windowMs: 15 * 60 * 1000, limit: 20 },
  catalog: { windowMs: 60 * 1000, limit: 300 },
  quote: { windowMs: 60 * 1000, limit: 120 },
  checkout: { windowMs: 10 * 60 * 1000, limit: 40 },
  reviews: { windowMs: 60 * 60 * 1000, limit: 10 },
};

/**
 * e2e only (E2E_TEST_HOOKS, refused in production): one machine signs up and pays many times a
 * minute, so the per-IP limits are lifted. The limits themselves are unit-tested.
 */
export const E2E_RATE_LIMITS: RateLimits = Object.fromEntries(
  Object.keys(DEFAULT_RATE_LIMITS).map((k) => [k, { windowMs: 60_000, limit: 100_000 }]),
) as unknown as RateLimits;

export function limiter(config: LimitConfig): RequestHandler {
  return rateLimit({
    windowMs: config.windowMs,
    limit: config.limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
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
