/** Gifting Studio (/api/gifting): box setup, ready bundles and the gift finder. */
import { giftFinderSchema } from '@bb/shared';
import { inArray } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { products } from '../db/schema';
import { parse, publicCache } from '../lib/http';
import { limiter } from '../lib/rate-limit';
import { findGifts, giftingConfig, readyBundles } from '../services/gifting';
import type { RouteContext } from './context';

const bundlesQuery = z.object({ occasion: z.string().trim().min(1).max(40).optional() });

export function giftingRouter(ctx: RouteContext): Router {
  const r = Router();
  r.use(limiter(ctx.rateLimits.catalog, { internalSecret: ctx.env.INTERNAL_API_SECRET }));

  r.get('/config', publicCache(), async (_req, res) => {
    res.json(await giftingConfig(ctx.db, await ctx.settings.getCheckout()));
  });

  r.get('/bundles', publicCache(), async (req, res) => {
    const { occasion } = parse(bundlesQuery, req.query);
    res.json(await readyBundles(ctx.db, ctx.catalog, occasion));
  });

  /** 3 answers (occasion, vibe, budget) → three items that fit in one box. */
  r.post('/finder', async (req, res) => {
    const answers = parse(giftFinderSchema, req.body);
    const config = await giftingConfig(ctx.db, await ctx.settings.getCheckout());
    const ids = [...new Set(config.items.map((i) => i.productId))];
    const rows = ids.length
      ? await ctx.db
          .select({ id: products.id, tags: products.tags })
          .from(products)
          .where(inArray(products.id, ids))
      : [];
    const tags = new Map(rows.map((p) => [p.id, p.tags]));
    res.set('Cache-Control', 'no-store');
    res.json(findGifts(config, tags, answers));
  });

  return r;
}
