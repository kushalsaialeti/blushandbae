/**
 * Finer admin permissions (Phase 1 of the content studio): publishing and archiving products,
 * review moderation, the data migration that keeps existing admins' access, and the dashboard
 * panels each permission unlocks.
 */
import { readFileSync } from 'node:fs';
import type { AdminDashboard, AdminProduct, Paged, TeamResponse } from '@bb/shared';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/lib/auth';
import { categories, users } from '../src/db/schema';
import { client, createTestApi, errorOf, TEST_OWNER, type TestApi } from './helpers';

let api: TestApi;
let owner: ReturnType<typeof client>;
let categoryId = '';

beforeAll(async () => {
  api = await createTestApi();
  owner = client(api.app);
  await owner.post('/api/admin/auth/login', {
    email: TEST_OWNER.email,
    password: TEST_OWNER.password,
  });
  const [c] = await api.db.select().from(categories).where(eq(categories.slug, 'hair'));
  categoryId = c?.id ?? '';
});
afterAll(async () => {
  await api.close();
});

const put = (c: ReturnType<typeof client>, url: string, body: object) =>
  c.agent.put(url).set('x-bb-client', 'web').send(body);
const del = (c: ReturnType<typeof client>, url: string) =>
  c.agent.delete(url).set('x-bb-client', 'web');

let seq = 0;
/** Creates a team member through the API (cap-checked) and signs them in. */
async function member(permissions: string[]) {
  seq += 1;
  const email = `perm${seq}@example.com`;
  const res = await owner.post('/api/admin/team', {
    name: `perm ${seq}`,
    email,
    password: 'team-password-12',
    permissions,
  });
  expect(res.status).toBe(201);
  const id = (res.body as TeamResponse).admins.find((a) => a.email === email)?.id ?? '';
  const c = client(api.app);
  await c.post('/api/admin/auth/login', { email, password: 'team-password-12' });
  return {
    c,
    /** Frees the slot (at most 3 active admins). */
    retire: () =>
      owner.agent
        .patch(`/api/admin/team/${id}`)
        .set('x-bb-client', 'web')
        .send({ status: 'disabled' }),
  };
}

const form = (slug: string, extra: Record<string, unknown> = {}) => ({
  name: `Perm ${slug}`,
  slug,
  description: 'A test product.',
  categoryId,
  tags: ['hair'],
  status: 'draft',
  variants: [
    { name: 'one', sku: `PERM-${slug.toUpperCase()}`, price: 299_00, mrp: 299_00, stock: 3 },
  ],
  ...extra,
});

describe('product permissions', () => {
  it('a catalogue editor saves drafts but cannot make them live, archive or delete', async () => {
    const editor = await member(['products']);
    const live = await editor.c.post(
      '/api/admin/products',
      form('perm-live', { status: 'active' }),
    );
    expect(live.status).toBe(403);
    expect(errorOf(live).code).toBe('needs_permission');

    const draft = await editor.c.post('/api/admin/products', form('perm-draft'));
    expect(draft.status).toBe(201);
    const made = (draft.body as { product: AdminProduct }).product;
    const id = made.id;
    const edit = (status: string) => ({
      ...form('perm-draft', { status }),
      variants: made.variants,
    });

    // Editing the draft is fine; publishing or archiving it is not.
    expect((await put(editor.c, `/api/admin/products/${id}`, edit('draft'))).status).toBe(200);
    expect((await put(editor.c, `/api/admin/products/${id}`, edit('active'))).status).toBe(403);
    expect((await put(editor.c, `/api/admin/products/${id}`, edit('archived'))).status).toBe(403);
    expect((await del(editor.c, `/api/admin/products/${id}`)).status).toBe(403);
    expect((await del(editor.c, `/api/admin/products/${id}/permanent`)).status).toBe(403);

    // The owner (every permission) can.
    expect((await put(owner, `/api/admin/products/${id}`, edit('active'))).status).toBe(200);
    await editor.retire();
  });

  it('publish and archive are separate permissions', async () => {
    const publisher = await member(['products', 'products.publish']);
    const made = await publisher.c.post(
      '/api/admin/products',
      form('perm-pub', { status: 'active' }),
    );
    expect(made.status).toBe(201);
    const product = (made.body as { product: AdminProduct }).product;
    const id = product.id;
    const edit = (status: string) => ({
      ...form('perm-pub', { status }),
      variants: product.variants,
    });
    expect((await del(publisher.c, `/api/admin/products/${id}`)).status).toBe(403);

    const archiver = await member(['products', 'products.archive']);
    expect((await del(archiver.c, `/api/admin/products/${id}`)).status).toBe(200);
    // Bringing it back from the archive as a draft needs archive, not publish.
    expect((await put(archiver.c, `/api/admin/products/${id}`, edit('draft'))).status).toBe(200);
    expect((await put(publisher.c, `/api/admin/products/${id}`, edit('archived'))).status).toBe(
      403,
    );
    await publisher.retire();
    await archiver.retire();
  });

  it('refuses publish or archive without the products permission itself', async () => {
    const res = await owner.post('/api/admin/team', {
      name: 'lonely',
      email: 'lonely@example.com',
      password: 'team-password-12',
      permissions: ['products.publish'],
    });
    expect(res.status).toBe(400);
  });
});

describe('the permissions migration', () => {
  it('gives admins who had "products" the permissions that used to come with it', async () => {
    const passwordHash = await hashPassword('team-password-12');
    await api.db.insert(users).values([
      {
        email: 'legacy-products@example.com',
        name: 'legacy',
        passwordHash,
        role: 'admin',
        status: 'disabled',
        permissions: ['products', 'orders'],
      },
      {
        email: 'legacy-orders@example.com',
        name: 'legacy',
        passwordHash,
        role: 'admin',
        status: 'disabled',
        permissions: ['orders'],
      },
    ]);
    const file = new URL('../drizzle/0006_permissions_v2.sql', import.meta.url);
    const migration = readFileSync(file, 'utf8');
    // Running it twice changes nothing more.
    await api.db.execute(sql.raw(migration));
    await api.db.execute(sql.raw(migration));
    const rows = await api.db
      .select({ email: users.email, permissions: users.permissions })
      .from(users)
      .where(sql`${users.email} like 'legacy-%'`);
    const byEmail = new Map(rows.map((r) => [r.email, [...r.permissions].sort()]));
    expect(byEmail.get('legacy-products@example.com')).toEqual(
      ['orders', 'products', 'products.archive', 'products.publish', 'reviews'].sort(),
    );
    expect(byEmail.get('legacy-orders@example.com')).toEqual(['orders']);
  });
});

describe('dashboard', () => {
  it('shows the owner catalogue health, pending reviews and content changes', async () => {
    const d = (await owner.get('/api/admin/dashboard')).body as AdminDashboard;
    expect(d.catalog?.active).toBeGreaterThan(0);
    expect(d.catalog?.attention['no-photos']).toBeGreaterThan(0); // the demo catalogue has none
    expect(d.pendingReviews).toBe(0);
    expect(d.content?.map((b) => b.key)).toContain('home');
  });

  it('fills only the panels a member can open', async () => {
    const orders = await member(['orders']);
    const d = (await orders.c.get('/api/admin/dashboard')).body as AdminDashboard;
    expect(d.latest).not.toBeNull();
    expect(d.catalog).toBeNull();
    expect(d.pendingReviews).toBeNull();
    expect(d.content).toBeNull();
    await orders.retire();

    const content = await member(['content']);
    const c = (await content.c.get('/api/admin/dashboard')).body as AdminDashboard;
    expect(c.content).not.toBeNull();
    expect(c.catalog).toBeNull();
    expect(c.latest).toBeNull();
    await content.retire();
  });

  it('links its warnings to matching product filters', async () => {
    const sold = await owner.post(
      '/api/admin/products',
      form('perm-sold-out', {
        status: 'active',
        variants: [{ name: 'one', sku: 'PERM-SOLD', price: 199_00, mrp: 199_00, stock: 0 }],
      }),
    );
    expect(sold.status).toBe(201);
    const list = async (attention: string) =>
      (
        (await owner.get(`/api/admin/products?attention=${attention}&q=perm-sold&limit=50`))
          .body as Paged<{
          slug: string;
        }>
      ).items.map((i) => i.slug);

    expect(await list('out-of-stock')).toContain('perm-sold-out');
    expect(await list('low-stock')).not.toContain('perm-sold-out');
    expect(await list('no-photos')).toContain('perm-sold-out');
    expect(await list('no-description')).not.toContain('perm-sold-out');

    const d = (await owner.get('/api/admin/dashboard')).body as AdminDashboard;
    const total = (
      (await owner.get('/api/admin/products?attention=out-of-stock&limit=1')).body as Paged<unknown>
    ).total;
    expect(d.catalog?.attention['out-of-stock']).toBe(total);
    expect((await owner.get('/api/admin/products?attention=nonsense')).status).toBe(400);
  });
});
