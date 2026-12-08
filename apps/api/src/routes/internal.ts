/**
 * Server-to-server endpoints, signed with the shared INTERNAL_API_SECRET in `x-bb-internal`.
 * Without the secret configured, or with a wrong one, they answer 404 like any unknown path.
 *
 * POST /api/internal/run-schedules: runs due scheduled publishes now. The storefront's cron route
 * calls it every few minutes, which also wakes an API host that sleeps when idle (Render free).
 */
import { Router } from 'express';
import { notFound } from '../lib/http';
import { isInternalRequest } from '../lib/rate-limit';
import { sweepContent } from '../services/content-sweep';
import type { RouteContext } from './context';

export function internalRouter(ctx: RouteContext): Router {
  const r = Router();
  r.use((req, res, next) => {
    if (!isInternalRequest(req, ctx.env.INTERNAL_API_SECRET)) {
      next(notFound());
      return;
    }
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  r.post('/run-schedules', async (_req, res) => {
    const result = await sweepContent(ctx.content, ctx.db, ctx.logger);
    res.json({
      published: result.published.map((p) => ({ key: p.key, revision: p.revision })),
      skipped: result.skipped.length,
      failed: result.failed.length,
    });
  });

  return r;
}
