/** Checkout (/api/checkout): the live quote and the pincode → city/state lookup. */
import { pincodeSchema, quoteRequestSchema } from '@bb/shared';
import { Router } from 'express';
import { currentCustomer, optionalCustomer } from '../lib/auth';
import { notFound, parse } from '../lib/http';
import { limiter } from '../lib/rate-limit';
import { quoteBag } from '../services/checkout';
import type { RouteContext } from './context';

export function checkoutRouter(ctx: RouteContext): Router {
  const r = Router();

  /** Prices the bag on the server (section 11.2). Called on every checkout change. */
  r.post(
    '/quote',
    limiter(ctx.rateLimits.quote),
    optionalCustomer(ctx.env, ctx.db),
    async (req, res) => {
      const body = parse(quoteRequestSchema, req.body);
      const settings = await ctx.settings.getCheckout();
      const { response } = await quoteBag(
        ctx.db,
        settings,
        { ...body, userId: currentCustomer(req)?.id ?? null },
        ctx.now(),
      );
      res.set('Cache-Control', 'no-store');
      res.json(response);
    },
  );

  r.get('/pincode/:pincode', limiter(ctx.rateLimits.quote), async (req, res) => {
    const pincode = parse(pincodeSchema, req.params.pincode);
    const found = await ctx.pincode(pincode);
    if (!found)
      throw notFound('We couldn’t look up that pincode. Please type your city and state.');
    res.set('Cache-Control', 'public, max-age=86400');
    res.json(found);
  });

  return r;
}
