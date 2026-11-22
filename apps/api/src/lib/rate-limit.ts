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
}

export const DEFAULT_RATE_LIMITS: RateLimits = {
  auth: { windowMs: 15 * 60 * 1000, limit: 20 },
  catalog: { windowMs: 60 * 1000, limit: 300 },
  quote: { windowMs: 60 * 1000, limit: 120 },
  checkout: { windowMs: 10 * 60 * 1000, limit: 40 },
};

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
