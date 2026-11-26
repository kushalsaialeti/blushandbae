/**
 * Database connection. One Drizzle type for both drivers:
 * - `pglite:<folder>` / `pglite:memory`: embedded Postgres running inside Node (local dev, tests)
 * - `postgres://…`: node-postgres against a managed Postgres (deployment)
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import pg from 'pg';
import * as schema from './schema';

export type Schema = typeof schema;
export type Db = PgDatabase<PgQueryResultHKT, Schema>;

export interface Database {
  db: Db;
  kind: 'pglite' | 'postgres';
  /** Applies every pending migration from apps/api/drizzle. */
  migrate: () => Promise<void>;
  close: () => Promise<void>;
}

/** apps/api/drizzle, whether running from src/db (tsx) or dist (one bundled file). */
const here = fileURLToPath(import.meta.url);
export const MIGRATIONS_FOLDER = resolve(
  here,
  /[\\/]dist[\\/]/.test(here) ? '../../drizzle' : '../../../drizzle',
);

export interface DatabaseOptions {
  migrationsFolder?: string;
  /** PEM of the server's CA (Supabase: Settings → Database → SSL certificate) to verify it. */
  caCert?: string | undefined;
  poolMax?: number;
}

/** The connection options from the environment (server, migrate, seed). */
export function databaseOptions(env: {
  DATABASE_CA_CERT?: string | undefined;
  DATABASE_POOL_MAX: number;
}): DatabaseOptions {
  return { caCert: env.DATABASE_CA_CERT, poolMax: env.DATABASE_POOL_MAX };
}

/**
 * node-postgres settings for a postgres:// URL. TLS is always on except for a local server
 * or `sslmode=disable`. With the CA certificate (DATABASE_CA_CERT) the server is verified too;
 * without it the connection is encrypted but the certificate isn't checked (Supabase signs with
 * its own CA, which Node doesn't know). Neon and other public-CA hosts: use sslmode=verify-full.
 */
export function pgPoolConfig(url: string, options: DatabaseOptions = {}): pg.PoolConfig {
  const u = new URL(url);
  const mode = u.searchParams.get('sslmode');
  for (const k of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) {
    u.searchParams.delete(k);
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  let ssl: pg.PoolConfig['ssl'];
  if (mode === 'disable' || (local && mode === null)) ssl = false;
  else if (options.caCert) {
    // Env vars are one line: a literal "\n" stands for a line break.
    ssl = { ca: options.caCert.replace(/\\n/g, '\n'), rejectUnauthorized: true };
  } else if (mode === 'verify-full' || mode === 'verify-ca') ssl = { rejectUnauthorized: true };
  // Encrypted but unverified: allowed outside production only (env validation refuses it there).
  else ssl = { rejectUnauthorized: false };
  return {
    connectionString: u.toString(),
    ssl,
    max: options.poolMax ?? 10,
    // Hosted poolers drop idle connections; recycle ours before they do.
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
  };
}

/** True when a postgres:// connection would be encrypted without checking the certificate. */
export function isUnverifiedTls(url: string, options: DatabaseOptions = {}): boolean {
  if (url.startsWith('pglite:')) return false;
  const ssl = pgPoolConfig(url, options).ssl;
  return typeof ssl === 'object' && ssl.rejectUnauthorized === false;
}

export function createDatabase(url: string, options: DatabaseOptions = {}): Database {
  const migrationsFolder = options.migrationsFolder ?? MIGRATIONS_FOLDER;

  if (url.startsWith('pglite:')) {
    const target = url.slice('pglite:'.length).trim();
    let client: PGlite;
    if (target === '' || target === 'memory') {
      client = new PGlite();
    } else {
      const dir = resolve(process.cwd(), target);
      mkdirSync(dir, { recursive: true });
      client = new PGlite(dir);
    }
    const db = drizzlePglite({ client, schema });
    return {
      db,
      kind: 'pglite',
      migrate: () => migratePglite(db, { migrationsFolder }),
      close: () => client.close(),
    };
  }

  const pool = new pg.Pool(pgPoolConfig(url, options));
  // A dropped idle connection must not crash the API; the pool reconnects on the next query.
  pool.on('error', (err) => {
    console.error('database: idle connection error', err.message);
  });
  const db = drizzlePg({ client: pool, schema });
  return {
    db,
    kind: 'postgres',
    migrate: () => migratePg(db, { migrationsFolder }),
    close: () => pool.end(),
  };
}
