import { createApp } from './app';
import { createDatabase, databaseOptions, isUnverifiedTls } from './db/client';
import { razorpayMode } from './env';
import { sweepSessions } from './lib/auth';
import { loadEnvOrExit } from './lib/load-env';
import { createLogger } from './lib/logger';
import { E2E_RATE_LIMITS, sweepRateLimits } from './lib/rate-limit';
import { createContentService } from './services/content';
import { sweepContent } from './services/content-sweep';
import { expireOrders } from './services/orders';
import { sweepOtpCodes } from './services/otp';
import { reconcileBeforeExpiry } from './services/payment-flow';
import { createPaymentProvider } from './services/payments';
import { createStorefrontRefresher } from './services/storefront-refresh';

async function main(): Promise<void> {
  const env = loadEnvOrExit();
  const logger = createLogger(env);
  const database = createDatabase(env.DATABASE_URL, databaseOptions(env));
  if (isUnverifiedTls(env.DATABASE_URL, databaseOptions(env))) {
    // Production refuses this in env validation; elsewhere, say so.
    logger.warn(
      'database certificate is not verified: set DATABASE_CA_CERT or sslmode=verify-full',
    );
  }

  // The embedded dev database migrates itself on start. A managed Postgres is migrated as a
  // deploy step (`pnpm db:migrate`), never implicitly.
  if (database.kind === 'pglite') await database.migrate();

  // Shared with the scheduled-publish sweep below (one cache, one refresher).
  const content = createContentService(database.db, {
    refresher: createStorefrontRefresher(env),
  });
  // One provider for the routes and the sweep (the mock keeps its test payments in memory).
  const payments = createPaymentProvider(env);
  const app = createApp({
    env,
    logger,
    db: database.db,
    content,
    payments,
    ...(env.E2E_TEST_HOOKS ? { rateLimits: E2E_RATE_LIMITS } : {}),
  });
  const server = app.listen(env.PORT, () => {
    logger.info(
      {
        port: env.PORT,
        env: env.NODE_ENV,
        db: database.kind,
        payments:
          env.PAYMENT_PROVIDER === 'razorpay'
            ? `razorpay (${razorpayMode(env.RAZORPAY_KEY_ID) ?? 'unknown'} mode)`
            : env.PAYMENT_PROVIDER,
      },
      'api listening',
    );
    if (env.PAYMENT_PROVIDER === 'razorpay' && razorpayMode(env.RAZORPAY_KEY_ID) === 'live') {
      logger.warn('Razorpay LIVE mode: payments take real money.');
    }
  });

  // Section 11.3: every 60 s, cancel unpaid online orders whose payment window has passed and
  // put their stock back, after asking Razorpay whether a payment came through after all.
  const settleDeps = { db: database.db, logger, payments };
  const sweeper = setInterval(() => {
    expireOrders(database.db, new Date(), (order) => reconcileBeforeExpiry(settleDeps, order))
      .then((n) => {
        if (n > 0) logger.info({ expired: n }, 'expired unpaid orders');
      })
      .catch((err: unknown) => {
        logger.error({ err }, 'order expiry sweep failed');
      });
  }, 60_000);
  sweeper.unref();

  // Content studio: every 60 s (and once at start, e.g. after a sleeping host wakes up), publish
  // what's scheduled and retry storefront refreshes that failed. Due rows are claimed with
  // SKIP LOCKED, so several API instances never publish one twice.
  const runSchedules = () => {
    sweepContent(content, database.db, logger).catch((err: unknown) => {
      logger.error({ err }, 'scheduled content sweep failed');
    });
  };
  runSchedules();
  const scheduler = setInterval(runSchedules, 60_000);
  scheduler.unref();

  // Every 10 minutes: drop ended sessions and rate-limit windows.
  const housekeeping = setInterval(() => {
    const now = new Date();
    Promise.all([
      sweepSessions(database.db, now),
      sweepRateLimits(database.db, now),
      sweepOtpCodes(database.db, now),
    ]).catch((err: unknown) => {
      logger.error({ err }, 'session / rate-limit sweep failed');
    });
  }, 10 * 60_000);
  housekeeping.unref();

  const shutdown = (signal: string): void => {
    logger.info({ signal }, 'shutting down');
    clearInterval(sweeper);
    clearInterval(scheduler);
    clearInterval(housekeeping);
    server.close(() => {
      void database.close().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => {
    shutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    shutdown('SIGINT');
  });
}

main().catch((err: unknown) => {
  console.error('api failed to start:', err);
  process.exit(1);
});
