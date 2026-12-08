/** Public catalogue (/api/catalog). Read-only, cacheable, rate-limited per IP. */
import {
  catalogQuerySchema,
  deliveryCheckQuerySchema,
  evaluateCod,
  idListQuerySchema,
  searchSuggestQuerySchema,
  shippingFor,
  slugSchema,
  testimonialsQuerySchema,
  type DeliveryCheckResponse,
} from '@bb/shared';
import { Router } from 'express';
import { currentCustomer, optionalCustomer } from '../lib/auth';
import { notFound, parse, publicCache } from '../lib/http';
import { limiter } from '../lib/rate-limit';
import { getCodProfile } from '../services/customers';
import { deliveryWindow } from '../services/delivery';
import { testimonials } from '../services/reviews';
import { storefrontSettings } from '../services/storefront';
import type { RouteContext } from './context';

export function catalogRouter(ctx: RouteContext): Router {
  const { catalog } = ctx;
  const r = Router();
  r.use(limiter(ctx.rateLimits.catalog, { internalSecret: ctx.env.INTERNAL_API_SECRET }));

  r.get('/categories', publicCache(), async (_req, res) => {
    res.json({ categories: await catalog.categories() });
  });

  r.get('/collections', publicCache(), async (_req, res) => {
    res.json({ collections: await catalog.collections() });
  });

  r.get('/collections/:slug', publicCache(), async (req, res) => {
    const slug = parse(slugSchema, req.params.slug);
    const collection = await catalog.collection(slug);
    if (!collection) throw notFound('We couldn’t find that collection.');
    res.json({ collection });
  });

  r.get('/settings', publicCache(30), async (_req, res) => {
    res.json(await storefrontSettings(ctx.db, ctx.settings, ctx.now()));
  });

  r.get('/testimonials', publicCache(), async (req, res) => {
    const q = parse(testimonialsQuerySchema, req.query);
    res.json({ testimonials: await testimonials(ctx.db, q.minRating, q.limit) });
  });

  r.get('/home', publicCache(), async (_req, res) => {
    res.json(await catalog.home());
  });

  r.get('/products', publicCache(), async (req, res) => {
    const query = parse(catalogQuerySchema, req.query);
    res.json(await catalog.listProducts(query));
  });

  r.get('/products/:slug', publicCache(), async (req, res) => {
    const slug = parse(slugSchema, req.params.slug);
    const product = await catalog.product(slug);
    if (!product) throw notFound('We couldn’t find that product.');
    res.json({ product });
  });

  /** Product cards by ID, in the order asked for (the wishlist). Hidden products are left out. */
  r.get('/product-cards', async (req, res) => {
    const { ids } = parse(idListQuerySchema, req.query);
    res.set('Cache-Control', 'no-store');
    res.json({ products: await catalog.productsByIds(ids) });
  });

  r.get('/search/suggest', publicCache(30), async (req, res) => {
    const { q } = parse(searchSuggestQuerySchema, req.query);
    res.json(await catalog.suggest(q));
  });

  r.get('/variants', async (req, res) => {
    const { ids } = parse(idListQuerySchema, req.query);
    res.set('Cache-Control', 'no-store');
    res.json({ variants: await catalog.variantsByIds(ids) });
  });

  /**
   * Delivery ETA + COD decision for a pincode (PDP). `value` is the bag value in paise; without
   * it the COD order limits are not checked, only the pincode and the customer's history.
   */
  r.get('/delivery-check', optionalCustomer(ctx.env, ctx.db), async (req, res) => {
    const { pincode, value } = parse(deliveryCheckQuerySchema, req.query);
    const settings = await ctx.settings.getCheckout();
    const customer = currentCustomer(req);
    const profile = await getCodProfile(ctx.db, { userId: customer?.id ?? null });
    const orderValue =
      value === undefined
        ? settings.codMinOrder
        : value + shippingFor(value, settings) + settings.codFee;
    const decision = evaluateCod(settings, { orderValue, pincode, customer: profile });
    const body: DeliveryCheckResponse = {
      pincode,
      ...deliveryWindow(ctx.now()),
      cod: decision.eligible
        ? { available: true, fee: decision.fee, message: decision.message }
        : { available: false, reason: decision.reason, message: decision.message },
    };
    res.set('Cache-Control', 'private, no-store');
    res.json(body);
  });

  return r;
}
