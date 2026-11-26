/** `pnpm db:migrate`: applies every pending migration in apps/api/drizzle. */
import { loadEnvOrExit } from '../lib/load-env';
import { createDatabase, databaseOptions } from './client';

const env = loadEnvOrExit();
const database = createDatabase(env.DATABASE_URL, databaseOptions(env));
try {
  await database.migrate();
  console.log(`migrations applied (${database.kind})`);
} finally {
  await database.close();
}
