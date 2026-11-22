import { createApp } from './app';
import { createDatabase } from './db/client';
import { loadEnvOrExit } from './lib/load-env';
import { createLogger } from './lib/logger';
import { E2E_RATE_LIMITS } from './lib/rate-limit';
import { expireOrders } from './services/orders';

async function main(): Promise<void> {
  const env = loadEnvOrExit();
  const logger = createLogger(env);
  const database = createDatabase(env.DATABASE_URL);

  // The embedded dev database migrates itself on start. A managed Postgres is migrated as a
  // deploy step (`pnpm db:migrate`), never implicitly.
  if (database.kind === 'pglite') await database.migrate();

  const app = createApp({
    env,
    logger,
    db: database.db,
    ...(env.E2E_TEST_HOOKS ? { rateLimits: E2E_RATE_LIMITS } : {}),
  });
  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, env: env.NODE_ENV, db: database.kind, payments: env.PAYMENT_PROVIDER },
      'api listening',
    );
  });

  // Section 11.3: every 60 s, cancel unpaid online orders whose payment window has passed and
  // put their stock back.
  const sweeper = setInterval(() => {
    expireOrders(database.db, new Date())
      .then((n) => {
        if (n > 0) logger.info({ expired: n }, 'expired unpaid orders');
      })
      .catch((err: unknown) => {
        logger.error({ err }, 'order expiry sweep failed');
      });
  }, 60_000);
  sweeper.unref();

  const shutdown = (signal: string): void => {
    logger.info({ signal }, 'shutting down');
    clearInterval(sweeper);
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
