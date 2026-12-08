/**
 * The content studio's data migrations, run against a database at the previous schema:
 * 0007 copies website content (and its saved versions) into drafts and revisions and grants
 * content.publish; 0008 then drops the old tables. Nothing the shop showed may change.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const DIR = new URL('../drizzle/', import.meta.url);
const files = readdirSync(DIR)
  .filter((f) => /^\d{4}_.*\.sql$/.test(f))
  .sort();

const run = (pg: PGlite, file: string) =>
  pg.exec(readFileSync(new URL(file, DIR), 'utf8').replaceAll('--> statement-breakpoint', ''));

let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  for (const f of files.filter((f) => f < '0007')) await run(pg, f);

  await pg.exec(`
    INSERT INTO users (id, email, name, password_hash, role, permissions) VALUES
      ('00000000-0000-4000-8000-000000000001', 'owner@example.com', 'owner', 'x', 'super_admin', '[]'),
      ('00000000-0000-4000-8000-000000000002', 'writer@example.com', 'writer', 'x', 'admin', '["content","orders"]'),
      ('00000000-0000-4000-8000-000000000003', 'packer@example.com', 'packer', 'x', 'admin', '["orders"]');
    INSERT INTO site_content (key, data, updated_at, updated_by) VALUES
      ('seo', '{"title":"live title","description":"d","shareImage":null}', '2026-12-01T10:00:00Z', '00000000-0000-4000-8000-000000000002'),
      ('store', '{"tagline":"t"}', '2026-12-02T10:00:00Z', NULL);
    INSERT INTO site_content_versions (key, data, actor_email, created_at) VALUES
      ('seo', '{"title":"first title"}', 'owner@example.com', '2026-11-30T10:00:00Z'),
      ('seo', '{"title":"live title"}', 'writer@example.com', '2026-12-01T10:00:00Z');
  `);
  for (const f of files.filter((f) => f >= '0007')) await run(pg, f);
});
afterAll(async () => {
  await pg.close();
});

describe('content studio migrations', () => {
  it('turns every saved block into a document whose draft and live revision match', async () => {
    const docs = await pg.query<{ key: string; draft: unknown; live: unknown; rev: number }>(`
      SELECT d.key, d.draft, r.data AS live, d.draft_rev AS rev
      FROM cms_documents d JOIN cms_revisions r ON r.id = d.published_revision_id
      ORDER BY d.key`);
    expect(docs.rows.map((d) => d.key)).toEqual(['seo', 'store']);
    for (const d of docs.rows) {
      expect(d.draft).toEqual(d.live);
      expect(d.rev).toBe(1);
    }
    expect(docs.rows[0]?.live).toMatchObject({ title: 'live title' });
  });

  it('keeps the saved versions as numbered history, the live content newest', async () => {
    const revs = await pg.query<{ number: number; title: string; source: string; email: string }>(`
      SELECT r.number, r.data->>'title' AS title, r.source, r.actor_email AS email
      FROM cms_revisions r JOIN cms_documents d ON d.id = r.document_id
      WHERE d.key = 'seo' ORDER BY r.number`);
    expect(revs.rows.map((r) => [r.number, r.title, r.email])).toEqual([
      [1, 'first title', 'owner@example.com'],
      [2, 'live title', 'writer@example.com'],
      [3, 'live title', 'writer@example.com'],
    ]);
    expect(revs.rows.every((r) => r.source === 'migration')).toBe(true);
  });

  it('lets everyone who could edit content keep publishing it', async () => {
    const users = await pg.query<{ email: string; permissions: string[] }>(
      `SELECT email, permissions FROM users WHERE role = 'admin' ORDER BY email`,
    );
    expect(users.rows).toEqual([
      { email: 'packer@example.com', permissions: ['orders'] },
      { email: 'writer@example.com', permissions: ['content', 'content.publish', 'orders'] },
    ]);
  });

  it('drops the old tables and switches row-level security on for the new ones', async () => {
    const tables = await pg.query<{ tablename: string; rowsecurity: boolean }>(`
      SELECT tablename, rowsecurity FROM pg_tables
      WHERE schemaname = 'public' AND tablename IN
        ('site_content', 'site_content_versions', 'cms_documents', 'cms_revisions')
      ORDER BY tablename`);
    expect(tables.rows).toEqual([
      { tablename: 'cms_documents', rowsecurity: true },
      { tablename: 'cms_revisions', rowsecurity: true },
    ]);
  });
});
