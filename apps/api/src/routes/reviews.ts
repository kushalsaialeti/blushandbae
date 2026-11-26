/** Public reviews (/api/products/:id/reviews): approved reviews and the rating summary. */
import { idSchema } from '@bb/shared';
import { Router } from 'express';
import { parse } from '../lib/http';
import { limiter } from '../lib/rate-limit';
import { approvedReviews } from '../services/reviews';
import type { RouteContext } from './context';

export function reviewsRouter(ctx: RouteContext): Router {
  const r = Router();
  r.use(limiter(ctx.rateLimits.catalog, { internalSecret: ctx.env.INTERNAL_API_SECRET }));
  // Not cached by browsers: an approved review should show on the next look.
  r.get('/:id/reviews', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    res.set('Cache-Control', 'no-cache');
    res.json(await approvedReviews(ctx.db, id));
  });
  return r;
}
