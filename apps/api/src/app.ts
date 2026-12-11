/**
 * Express app: middleware order + route mounting. Every route lives under /api.
 * Order: security headers → CORS (WEB_ORIGIN only) → cookies → JSON body → CSRF guard → routes.
 */
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import type { Db } from './db/client';
import type { Env } from './env';
import { csrfGuard, errorHandler, notFoundHandler } from './lib/http';
import { DEFAULT_RATE_LIMITS, type RateLimits } from './lib/rate-limit';
import { accountRouter } from './routes/account';
import { adminAuthRouter } from './routes/admin-auth';
import { adminReviewsRouter } from './routes/admin-reviews';
import { adminCatalogRouter } from './routes/admin/catalog';
import { adminContentRouter } from './routes/admin/content';
import { adminMediaRouter } from './routes/admin/media';
import {
  adminAuditRouter,
  adminCouponsRouter,
  adminCustomersRouter,
  adminSettingsRouter,
  adminTeamRouter,
} from './routes/admin/management';
import { adminDashboardRouter, adminOrdersRouter } from './routes/admin/orders';
import { authRouter } from './routes/auth';
import { catalogRouter } from './routes/catalog';
import { checkoutRouter } from './routes/checkout';
import { contentRouter } from './routes/content';
import { giftingRouter } from './routes/gifting';
import { newsletterRouter } from './routes/newsletter';
import { ordersRouter } from './routes/orders';
import { paymentsRouter } from './routes/payments';
import { reviewsRouter } from './routes/reviews';
import { testHooksRouter } from './routes/test-hooks';
import type { RouteContext } from './routes/context';
import { createCatalogService } from './services/catalog';
import { createNotifier, type Notifier } from './services/notify';
import { createPaymentProvider, type PaymentProvider } from './services/payments';
import { createGoogleAuthFromEnv, type GoogleAuth } from './services/google';
import { createOtpSender, type OtpSender } from './services/otp';
import { createPincodeLookup, type PincodeLookup } from './services/pincode';
import { createContentService, type ContentService } from './services/content';
import { createCloudinaryLookup, type MediaLookup } from './services/media';
import { createSettingsService, type SettingsService } from './services/settings';
import { createStorefrontRefresher, type StorefrontRefresher } from './services/storefront-refresh';
import { internalRouter } from './routes/internal';

export type { ApiErrorBody } from './lib/http';

export interface AppDeps {
  env: Env;
  logger: Logger;
  db: Db;
  rateLimits?: RateLimits;
  notifier?: Notifier;
  settings?: SettingsService;
  content?: ContentService;
  mediaLookup?: MediaLookup;
  /** Tells the storefront to drop its cached content after a publish (tests pass a fake). */
  storefront?: StorefrontRefresher;
  payments?: PaymentProvider;
  /** Google sign-in (tests pass a fake; null turns it off). Default: from the environment. */
  google?: GoogleAuth | null;
  /** Phone code sender (tests pass one that records codes). Default: from the environment. */
  otp?: OtpSender;
  pincode?: PincodeLookup;
  now?: () => Date;
}

/** Paths that skip the CSRF header check (signed by the payment gateway instead). */
const CSRF_EXEMPT = ['/api/payments/webhook'];

export function createApp(deps: AppDeps): Express {
  const now = deps.now ?? (() => new Date());
  const ctx: RouteContext = {
    env: deps.env,
    logger: deps.logger,
    db: deps.db,
    rateLimits: deps.rateLimits ?? DEFAULT_RATE_LIMITS,
    notifier: deps.notifier ?? createNotifier(deps.env, deps.logger),
    settings: deps.settings ?? createSettingsService(deps.db),
    catalog: createCatalogService(deps.db, now),
    content:
      deps.content ??
      createContentService(deps.db, {
        now,
        refresher: deps.storefront ?? createStorefrontRefresher(deps.env),
      }),
    mediaLookup: deps.mediaLookup ?? createCloudinaryLookup(deps.env),
    payments: deps.payments ?? createPaymentProvider(deps.env),
    google: deps.google === undefined ? createGoogleAuthFromEnv(deps.env) : deps.google,
    otp: deps.otp ?? createOtpSender(deps.env, deps.logger),
    pincode: deps.pincode ?? createPincodeLookup(deps.env.PINCODE_LOOKUP_URL),
    now,
  };

  const app = express();
  app.disable('x-powered-by');
  // Proxy hops in front of the API, so req.ip (and every rate limit) is the shopper's real IP.
  app.set('trust proxy', deps.env.TRUST_PROXY ?? 1);
  app.use(helmet());
  // An allow-list (not a string): only the storefront origin gets CORS headers back.
  app.use(cors({ origin: [deps.env.WEB_ORIGIN], credentials: true }));
  app.use(cookieParser());
  // The webhook signature is computed over the exact bytes Razorpay sent, so that route gets the
  // raw body; express.json() then skips it (the body is already read).
  app.use('/api/payments/webhook', express.raw({ type: '*/*', limit: '1mb' }));
  // Policy pages can be long; only the content editor gets the larger limit.
  app.use('/api/admin/content', express.json({ limit: '1mb' }));
  // Product CSV imports carry the file's text (2 MB, plus JSON quoting).
  app.use('/api/admin/products/import', express.json({ limit: '3mb' }));
  app.use(express.json({ limit: '100kb' }));
  app.use(csrfGuard(CSRF_EXEMPT));

  const api = express.Router();
  api.get('/health', (_req, res) => {
    res.json({ ok: true });
  });
  api.use('/auth', authRouter(ctx));
  api.use('/admin/auth', adminAuthRouter(ctx));
  api.use('/admin/reviews', adminReviewsRouter(ctx));
  api.use('/admin/dashboard', adminDashboardRouter(ctx));
  api.use('/admin/orders', adminOrdersRouter(ctx));
  api.use('/admin/settings', adminSettingsRouter(ctx));
  api.use('/admin/coupons', adminCouponsRouter(ctx));
  api.use('/admin/customers', adminCustomersRouter(ctx));
  api.use('/admin/team', adminTeamRouter(ctx));
  api.use('/admin/audit', adminAuditRouter(ctx));
  api.use('/admin/content', adminContentRouter(ctx));
  api.use('/admin/media', adminMediaRouter(ctx));
  // products, categories, collections, gift-boxes, gift-wraps, media (products permission)
  api.use('/admin', adminCatalogRouter(ctx));
  api.use('/me', accountRouter(ctx));
  api.use('/products', reviewsRouter(ctx));
  api.use('/catalog', catalogRouter(ctx));
  api.use('/content', contentRouter(ctx));
  api.use('/newsletter', newsletterRouter(ctx));
  api.use('/gifting', giftingRouter(ctx));
  api.use('/checkout', checkoutRouter(ctx));
  api.use('/orders', ordersRouter(ctx));
  api.use('/payments', paymentsRouter(ctx));
  api.use('/internal', internalRouter(ctx));
  if (deps.env.E2E_TEST_HOOKS) api.use('/test-hooks', testHooksRouter(ctx));
  app.use('/api', api);

  app.use(notFoundHandler);
  app.use(errorHandler(deps.logger));
  return app;
}
