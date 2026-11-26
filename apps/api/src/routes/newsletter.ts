/** "the bae list" (/api/newsletter): stores a WhatsApp number with the consent shown in the UI. */
import { newsletterSchema } from '@bb/shared';
import { Router } from 'express';
import { newsletterSignups } from '../db/schema';
import { parse } from '../lib/http';
import { limiter } from '../lib/rate-limit';
import type { RouteContext } from './context';

export function newsletterRouter(ctx: RouteContext): Router {
  const r = Router();
  r.post(
    '/',
    limiter(ctx.rateLimits.auth, { store: { db: ctx.db, name: 'newsletter' } }),
    async (req, res) => {
      const input = parse(newsletterSchema, req.body);
      // Joining twice is fine: the same answer, no duplicate row, nothing revealed.
      await ctx.db
        .insert(newsletterSignups)
        .values({ phone: input.phone, source: input.source })
        .onConflictDoNothing({ target: newsletterSignups.phone });
      res.status(201).json({ ok: true });
    },
  );
  return r;
}
