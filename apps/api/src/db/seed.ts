/**
 * `pnpm db:seed`: migrates, then seeds. Run it while the API is stopped (the embedded database
 * allows one process at a time).
 *
 * - Creates the super admin from SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD (once; never changed).
 * - Adds the demo catalogue, except in production where it needs `--demo`.
 */
import { loadEnvOrExit } from '../lib/load-env';
import { createDatabase, databaseOptions } from './client';
import { SeedError, seedDatabase } from './seed-db';

const env = loadEnvOrExit();
const demoCatalog = env.NODE_ENV !== 'production' || process.argv.includes('--demo');
const superAdmin =
  env.SUPER_ADMIN_EMAIL && env.SUPER_ADMIN_PASSWORD
    ? { email: env.SUPER_ADMIN_EMAIL, password: env.SUPER_ADMIN_PASSWORD }
    : undefined;

if (!superAdmin) {
  console.warn(
    'SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD are not set: skipping the super admin (set them in .env and run again).',
  );
}

const database = createDatabase(env.DATABASE_URL, databaseOptions(env));
try {
  await database.migrate();
  const result = await seedDatabase(database.db, { superAdmin, demoCatalog });
  console.log(
    [
      `seeded (${database.kind})`,
      `super admin: ${result.superAdmin}`,
      `categories: ${result.categories}`,
      `products: ${result.products}`,
      `variants: ${result.variants}`,
      `collections: ${result.collections}`,
    ].join('\n  '),
  );
} catch (err: unknown) {
  if (err instanceof SeedError) {
    console.error(`seed failed: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
} finally {
  await database.close();
}
