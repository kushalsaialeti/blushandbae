/**
 * `pnpm db:reset-owner-password`: sets the super admin's password to SUPER_ADMIN_PASSWORD and
 * signs them out everywhere. For when the owner is locked out. Run with the API stopped.
 */
import { staffPasswordSchema } from '@bb/shared';
import { eq, sql } from 'drizzle-orm';
import { hashPassword } from '../lib/auth';
import { loadEnvOrExit } from '../lib/load-env';
import { createDatabase, databaseOptions } from './client';
import { users } from './schema';

const env = loadEnvOrExit();
const parsed = staffPasswordSchema.safeParse(env.SUPER_ADMIN_PASSWORD);
if (!parsed.success) {
  console.error('Set SUPER_ADMIN_PASSWORD (12+ characters) in .env first.');
  process.exit(1);
}

const database = createDatabase(env.DATABASE_URL, databaseOptions(env));
try {
  const [owner] = await database.db
    .update(users)
    .set({
      passwordHash: await hashPassword(parsed.data),
      tokenVersion: sql`${users.tokenVersion} + 1`,
      status: 'active',
    })
    .where(eq(users.role, 'super_admin'))
    .returning({ email: users.email });
  if (!owner) {
    console.error('No super admin yet. Run `pnpm db:seed` first.');
    process.exitCode = 1;
  } else {
    console.log('Super admin password reset; all their sessions were signed out.');
  }
} finally {
  await database.close();
}
