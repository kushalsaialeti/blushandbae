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

export function createDatabase(url: string, options: { migrationsFolder?: string } = {}): Database {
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

  const pool = new pg.Pool({ connectionString: url, max: 10 });
  const db = drizzlePg({ client: pool, schema });
  return {
    db,
    kind: 'postgres',
    migrate: () => migratePg(db, { migrationsFolder }),
    close: () => pool.end(),
  };
}
