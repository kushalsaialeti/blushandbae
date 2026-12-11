import type {
  AdminCustomer,
  AdminDashboard,
  AdminOrderDetail,
  AdminProduct,
  AuditEntry,
  CreateOrderResponse,
  MediaSignature,
  Paged,
  ProductDetail,
  QuoteResponse,
  TeamResponse,
} from '@bb/shared';
import { DEFAULT_CHECKOUT_SETTINGS } from '@bb/shared';
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { categories } from '../src/db/schema';
import { client, createTestApi, errorOf, shopper, TEST_OWNER, type TestApi } from './helpers';

let api: TestApi;
let owner: ReturnType<typeof client>;
beforeAll(async () => {
  api = await createTestApi();
  owner = client(api.app);
  const res = await owner.post('/api/admin/auth/login', {
    email: TEST_OWNER.email,
    password: TEST_OWNER.password,
  });
  expect(res.status).toBe(200);
});
afterAll(async () => {
  await api.close();
});

const put = (c: ReturnType<typeof client>, url: string, body: object) =>
  c.agent.put(url).set('x-bb-client', 'web').send(body);
const patch = (c: ReturnType<typeof client>, url: string, body: object) =>
  c.agent.patch(url).set('x-bb-client', 'web').send(body);
const del = (c: ReturnType<typeof client>, url: string) =>
  c.agent.delete(url).set('x-bb-client', 'web');

let seq = 0;
async function createAdmin(permissions: string[]) {
  seq += 1;
  const email = `team${seq}@example.com`;
  const res = await owner.post('/api/admin/team', {
    name: `team ${seq}`,
    email,
    password: 'team-password-12',
    permissions,
  });
  return { res, email };
}
async function signIn(email: string, password = 'team-password-12') {
  const c = client(api.app);
  const res = await c.post('/api/admin/auth/login', { email, password });
  expect(res.status).toBe(200);
  return c;
}
const teamOf = (res: { body: unknown }) => res.body as TeamResponse;

async function variantOf(slug: string) {
  const res = await request(api.app).get(`/api/catalog/products/${slug}`);
  const p = (res.body as { product: ProductDetail }).product;
  return { productId: p.id, variantId: p.variants[0]?.id ?? '', stock: p.variants[0]?.stock ?? 0 };
}

let phone = 9500000000;
async function codOrder(slug: string) {
  phone += 1;
  const p = String(phone);
  const { variantId } = await variantOf(slug);
  const res = await (
    await shopper(api.app, 'riya')
  ).post('/api/orders', {
    items: [{ variantId, quantity: 1 }],
    paymentMethod: 'cod',
    contact: { name: 'riya', phone: p, email: 'riya@example.com' },
    shippingAddress: {
      name: 'riya',
      phone: p,
      line1: '4b rose residency',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500033',
    },
  });
  expect(res.status).toBe(201);
  return res.body as CreateOrderResponse;
}

describe('team: the 3-admin cap (section 11.4)', () => {
  it('lets the super admin create 3 admins, refuses the 4th, and frees a slot on disable', async () => {
    const created: string[] = [];
    for (let i = 0; i < 3; i++) {
      const { res, email } = await createAdmin(['orders']);
      expect(res.status).toBe(201);
      created.push(email);
    }
    expect(teamOf(await owner.get('/api/admin/team'))).toMatchObject({
      limit: 3,
      active: 3,
      slotsLeft: 0,
    });
    const fourth = await createAdmin(['orders']);
    expect(fourth.res.status).toBe(409);
    expect(errorOf(fourth.res).code).toBe('admin_cap');

    const team = teamOf(await owner.get('/api/admin/team'));
    const first = team.admins.find((a) => a.email === created[0]);
    const off = await patch(owner, `/api/admin/team/${first?.id ?? ''}`, { status: 'disabled' });
    expect(teamOf(off).slotsLeft).toBe(1);
    const fifth = await createAdmin(['products']);
    expect(fifth.res.status).toBe(201);
    // Re-enabling when full is refused too.
    const back = await patch(owner, `/api/admin/team/${first?.id ?? ''}`, { status: 'active' });
    expect(back.status).toBe(409);

    // Free the slots for the other tests.
    for (const a of teamOf(await owner.get('/api/admin/team')).admins) {
      await del(owner, `/api/admin/team/${a.id}`);
    }
    expect(teamOf(await owner.get('/api/admin/team')).active).toBe(0);
  });

  it('signs an admin out everywhere when disabled or when access changes', async () => {
    const { email } = await createAdmin(['orders']);
    const c = await signIn(email);
    expect((await c.get('/api/admin/orders')).status).toBe(200);
    const id =
      teamOf(await owner.get('/api/admin/team')).admins.find((a) => a.email === email)?.id ?? '';
    await patch(owner, `/api/admin/team/${id}`, { permissions: ['orders', 'customers'] });
    expect((await c.get('/api/admin/orders')).status).toBe(401);
    const again = await signIn(email);
    expect((await again.get('/api/admin/customers')).status).toBe(200);
    await patch(owner, `/api/admin/team/${id}`, { password: 'brand-new-password-1' });
    expect((await again.get('/api/admin/orders')).status).toBe(401);
    await del(owner, `/api/admin/team/${id}`);
  });

  it('only the super admin sees the team and the audit log; the role can never be granted', async () => {
    const { email } = await createAdmin(['orders', 'products', 'settings', 'coupons', 'customers']);
    const c = await signIn(email);
    expect((await c.get('/api/admin/team')).status).toBe(403);
    expect((await c.get('/api/admin/audit')).status).toBe(403);
    const sneaky = await owner.post('/api/admin/team', {
      name: 'xavier',
      email: 'xavier@example.com',
      password: 'team-password-12',
      permissions: ['orders'],
      role: 'super_admin',
    });
    expect(sneaky.status).toBe(201);
    const team = teamOf(sneaky);
    expect(team.admins.every((a) => a.role === 'admin')).toBe(true);
    for (const a of team.admins) await del(owner, `/api/admin/team/${a.id}`);
  });
});

describe('permissions are checked on the server', () => {
  it('an orders-only admin gets 403 on products and settings', async () => {
    const { email } = await createAdmin(['orders']);
    const c = await signIn(email);
    expect((await c.get('/api/admin/orders')).status).toBe(200);
    expect((await c.get('/api/admin/dashboard')).status).toBe(200);
    expect((await c.get('/api/admin/products')).status).toBe(403);
    expect((await c.get('/api/admin/settings/checkout')).status).toBe(403);
    expect((await put(c, '/api/admin/settings/checkout', DEFAULT_CHECKOUT_SETTINGS)).status).toBe(
      403,
    );
    expect((await c.get('/api/admin/coupons')).status).toBe(403);
    expect((await c.get('/api/admin/customers')).status).toBe(403);
    expect((await c.get('/api/admin/reviews')).status).toBe(403);
    expect((await request(api.app).get('/api/admin/orders')).status).toBe(401);
    const id =
      teamOf(await owner.get('/api/admin/team')).admins.find((a) => a.email === email)?.id ?? '';
    await del(owner, `/api/admin/team/${id}`);
  });
});

describe('checkout settings', () => {
  it('apply to the next quote at once, refuse turning both methods off, and audit only changes', async () => {
    const { variantId } = await variantOf('bunny-plush-bag-charm');
    const quote = async () =>
      (
        await client(api.app).post('/api/checkout/quote', {
          items: [{ variantId, quantity: 1 }],
          pincode: '500033',
        })
      ).body as QuoteResponse;
    expect((await quote()).cod.available).toBe(true);

    const off = await put(owner, '/api/admin/settings/checkout', {
      ...DEFAULT_CHECKOUT_SETTINGS,
      codEnabled: false,
    });
    expect(off.status).toBe(200);
    expect((await quote()).cod).toMatchObject({ available: false, reason: 'disabled' });

    const both = await put(owner, '/api/admin/settings/checkout', {
      ...DEFAULT_CHECKOUT_SETTINGS,
      codEnabled: false,
      onlinePaymentsEnabled: false,
    });
    expect(both.status).toBe(400);

    const log = (await owner.get('/api/admin/audit?limit=5')).body as Paged<AuditEntry>;
    const entry = log.items.find((a) => a.action === 'settings.checkout');
    expect(entry?.data).toEqual({ codEnabled: { from: true, to: false } });

    await put(owner, '/api/admin/settings/checkout', DEFAULT_CHECKOUT_SETTINGS);
    expect((await quote()).cod.available).toBe(true);
  });
});

describe('orders', () => {
  it('moves through the allowed statuses; shipping needs courier + AWB; cancel restocks', async () => {
    const before = (await variantOf('cherry-bow-keychain')).stock;
    const placed = await codOrder('cherry-bow-keychain');
    const list = (await owner.get(`/api/admin/orders?q=${placed.order.number}`)).body as Paged<{
      id: string;
      number: string;
    }>;
    const id = list.items[0]?.id ?? '';
    expect(list.items[0]?.number).toBe(placed.order.number);

    const skip = await patch(owner, `/api/admin/orders/${id}/status`, { status: 'delivered' });
    expect(skip.status).toBe(409);
    expect(errorOf(skip).code).toBe('invalid_transition');

    const packed = (await patch(owner, `/api/admin/orders/${id}/status`, { status: 'packed' }))
      .body as AdminOrderDetail;
    expect(packed.view.status).toBe('packed');
    expect(packed.nextStatuses).toEqual(['shipped', 'cancelled']);

    const noAwb = await patch(owner, `/api/admin/orders/${id}/status`, {
      status: 'shipped',
      courier: 'Delhivery',
    });
    expect(noAwb.status).toBe(400);
    expect(errorOf(noAwb).code).toBe('courier_and_awb_required');

    const shipped = (
      await patch(owner, `/api/admin/orders/${id}/status`, {
        status: 'shipped',
        courier: 'Delhivery',
        awb: 'DL123456789',
      })
    ).body as AdminOrderDetail;
    expect(shipped.view).toMatchObject({ courier: 'Delhivery', awb: 'DL123456789' });

    const delivered = (
      await patch(owner, `/api/admin/orders/${id}/status`, { status: 'delivered' })
    ).body as AdminOrderDetail;
    expect(delivered.view.paymentStatus).toBe('paid'); // COD delivered = cash in
    expect(delivered.view.timeline.every((t) => t.at !== null)).toBe(true);
    expect(delivered.events.map((e) => e.type)).toEqual(
      expect.arrayContaining(['created', 'confirmed', 'packed', 'shipped', 'delivered']),
    );
    expect(delivered.events.find((e) => e.type === 'packed')?.actor).toBe('owner');

    const second = await codOrder('cherry-bow-keychain');
    const id2 =
      (
        (await owner.get(`/api/admin/orders?q=${second.order.number}`)).body as Paged<{
          id: string;
        }>
      ).items[0]?.id ?? '';
    await patch(owner, `/api/admin/orders/${id2}/status`, {
      status: 'cancelled',
      note: 'asked to cancel',
    });
    expect((await variantOf('cherry-bow-keychain')).stock).toBe(before - 1);

    const note = await owner.post(`/api/admin/orders/${id2}/notes`, { note: 'called, all good' });
    expect((note.body as AdminOrderDetail).events.at(-1)).toMatchObject({
      type: 'note',
      note: 'called, all good',
    });
  });

  it('marks cash collected on a shipped COD order', async () => {
    const placed = await codOrder('velvet-scrunchies-set-of-5');
    const id =
      (
        (await owner.get(`/api/admin/orders?q=${placed.order.number}`)).body as Paged<{
          id: string;
        }>
      ).items[0]?.id ?? '';
    expect((await patch(owner, `/api/admin/orders/${id}/cod-paid`, {})).status).toBe(409);
    await patch(owner, `/api/admin/orders/${id}/status`, { status: 'packed' });
    await patch(owner, `/api/admin/orders/${id}/status`, {
      status: 'shipped',
      courier: 'Blue Dart',
      awb: 'BD1',
    });
    const paid = (await patch(owner, `/api/admin/orders/${id}/cod-paid`, {}))
      .body as AdminOrderDetail;
    expect(paid.view.paymentStatus).toBe('paid');
  });

  it('counts the dashboard', async () => {
    const d = (await owner.get('/api/admin/dashboard')).body as AdminDashboard;
    expect(d.today.orders).toBeGreaterThan(0);
    expect(d.latest?.length).toBeGreaterThan(0);
    expect(d.toPack).toBeGreaterThanOrEqual(0);
  });

  it('shows customer names and phones on the dashboard only to admins who handle orders', async () => {
    const { res, email } = await createAdmin(['products']);
    expect(res.status).toBe(201);
    const products = await signIn(email);
    const d = (await products.get('/api/admin/dashboard')).body as AdminDashboard;
    expect(d.latest).toBeNull();
    expect(d.today.orders).toBeGreaterThan(0);
    const id = teamOf(res).admins.find((a) => a.email === email)?.id ?? '';
    await patch(owner, `/api/admin/team/${id}`, { status: 'disabled' });
  });
});

describe('products', () => {
  const [cat] = [{ id: '' }];
  beforeAll(async () => {
    const [c] = await api.db.select().from(categories).where(eq(categories.slug, 'hair'));
    cat.id = c?.id ?? '';
  });
  const form = (extra: Record<string, unknown> = {}) => ({
    name: 'Pearl Bow Barrette',
    slug: 'pearl-bow-barrette',
    description: 'A satin bow with a pearl centre.',
    categoryId: cat.id,
    tags: ['hair', 'bow', 'pearl'],
    status: 'active',
    variants: [
      { name: 'blush', sku: 'hr-bow-prl-bls', price: 299_00, mrp: 349_00, stock: 12 },
      { name: 'ivory', sku: 'HR-BOW-PRL-IVR', price: 299_00, mrp: 349_00, stock: 4 },
    ],
    ...extra,
  });

  it('creates, edits (removed variants are switched off), archives and audits', async () => {
    const created = await owner.post('/api/admin/products', form());
    expect(created.status).toBe(201);
    const p = (created.body as { product: AdminProduct }).product;
    expect(p.variants.map((v) => v.sku)).toEqual(['HR-BOW-PRL-BLS', 'HR-BOW-PRL-IVR']);
    expect((await request(api.app).get('/api/catalog/products/pearl-bow-barrette')).status).toBe(
      200,
    );

    expect((await owner.post('/api/admin/products', form())).status).toBe(409);

    const blush = p.variants[0];
    const edited = await put(owner, `/api/admin/products/${p.id}`, {
      ...form({ name: 'Pearl Bow Barrette, Large' }),
      variants: [{ ...blush, stock: 20 }],
    });
    const after = (edited.body as { product: AdminProduct }).product;
    expect(after.name).toBe('Pearl Bow Barrette, Large');
    expect(after.variants.find((v) => v.sku === 'HR-BOW-PRL-IVR')?.isActive).toBe(false);
    expect(after.variants.find((v) => v.sku === 'HR-BOW-PRL-BLS')?.stock).toBe(20);

    const search = (await owner.get('/api/admin/products?q=hr-bow')).body as Paged<{
      slug: string;
    }>;
    expect(search.items.map((i) => i.slug)).toContain('pearl-bow-barrette');

    const archived = await del(owner, `/api/admin/products/${p.id}`);
    expect((archived.body as { product: AdminProduct }).product.status).toBe('archived');
    expect((await request(api.app).get('/api/catalog/products/pearl-bow-barrette')).status).toBe(
      404,
    );

    const log = (await owner.get('/api/admin/audit?limit=10')).body as Paged<AuditEntry>;
    const update = log.items.find((a) => a.action === 'product.update');
    expect(update?.data).toMatchObject({ name: { to: 'Pearl Bow Barrette, Large' } });
  });

  it('deletes a never-ordered product for good, but refuses one that has orders', async () => {
    const created = await owner.post(
      '/api/admin/products',
      form({
        name: 'Satin Scrunchie Trio',
        slug: 'satin-scrunchie-trio',
        variants: [{ name: 'mixed', sku: 'HR-SCR-TRIO', price: 199_00, mrp: 199_00, stock: 5 }],
      }),
    );
    expect(created.status).toBe(201);
    const p = (created.body as { product: AdminProduct }).product;
    expect((await del(owner, `/api/admin/products/${p.id}/permanent`)).status).toBe(204);
    expect((await owner.get(`/api/admin/products/${p.id}`)).status).toBe(404);
    expect((await del(owner, `/api/admin/products/${p.id}/permanent`)).status).toBe(404);
    const log = (await owner.get('/api/admin/audit?limit=5')).body as Paged<AuditEntry>;
    expect(log.items.some((a) => a.action === 'product.delete')).toBe(true);

    await codOrder('cherry-bow-keychain');
    const { productId } = await variantOf('cherry-bow-keychain');
    const refused = await del(owner, `/api/admin/products/${productId}/permanent`);
    expect(refused.status).toBe(409);
    expect(errorOf(refused).code).toBe('has_orders');
    expect((await request(api.app).get('/api/catalog/products/cherry-bow-keychain')).status).toBe(
      200,
    );
  });

  it('refuses to delete a category that still has products', async () => {
    const res = await del(owner, `/api/admin/categories/${cat.id}`);
    expect(res.status).toBe(409);
    const made = await owner.post('/api/admin/categories', {
      name: 'socks',
      slug: 'socks',
      sort: 9,
    });
    const id = (made.body as { categories: { id: string; slug: string }[] }).categories.find(
      (c) => c.slug === 'socks',
    )?.id;
    expect((await del(owner, `/api/admin/categories/${id ?? ''}`)).status).toBe(200);
  });
});

describe('coupons and customers', () => {
  it('creates and edits coupons; codes are unique', async () => {
    const body = {
      code: 'bestie15',
      type: 'percent',
      value: 15,
      maxDiscount: 200_00,
      minOrder: 999_00,
    };
    expect((await owner.post('/api/admin/coupons', body)).status).toBe(201);
    expect((await owner.post('/api/admin/coupons', body)).status).toBe(409);
    expect(
      (await owner.post('/api/admin/coupons', { ...body, code: 'TOOMUCH', value: 95 })).status,
    ).toBe(400);
  });

  it('lists customers with their orders, and blocks COD for one', async () => {
    const c = client(api.app);
    await c.post('/api/auth/register', {
      name: 'nisha',
      email: 'nisha@example.com',
      password: 'a-long-password-1',
    });
    const list = (await owner.get('/api/admin/customers?q=nisha')).body as Paged<AdminCustomer>;
    const nisha = list.items[0];
    expect(nisha).toMatchObject({ email: 'nisha@example.com', orders: 0, codBlocked: false });
    const blocked = await patch(owner, `/api/admin/customers/${nisha?.id ?? ''}`, {
      codBlocked: true,
    });
    expect((blocked.body as { customer: AdminCustomer }).customer.codBlocked).toBe(true);
    const { variantId } = await variantOf('bunny-plush-bag-charm');
    const q = (
      await c.post('/api/checkout/quote', {
        items: [{ variantId, quantity: 1 }],
        pincode: '500033',
      })
    ).body as QuoteResponse;
    expect(q.cod).toMatchObject({ available: false, reason: 'customer_blocked' });
  });
});

describe('media uploads', () => {
  it('needs Cloudinary keys, then signs folder + timestamp with the secret', async () => {
    const res = await owner.post('/api/admin/media/sign', { folder: 'products' });
    expect(res.status).toBe(503);
    const withKeys = await createTestApi({
      seed: true,
      env: { CLOUDINARY_CLOUD_NAME: 'bb', CLOUDINARY_API_KEY: '123', CLOUDINARY_API_SECRET: 'shh' },
    });
    try {
      const c = client(withKeys.app);
      await c.post('/api/admin/auth/login', {
        email: TEST_OWNER.email,
        password: TEST_OWNER.password,
      });
      const sig = (await c.post('/api/admin/media/sign', { folder: 'products' }))
        .body as MediaSignature;
      const expected = createHash('sha1')
        .update(
          `allowed_formats=jpg,png,webp,avif,heic,gif&folder=blushandbae/products&timestamp=${sig.timestamp}shh`,
        )
        .digest('hex');
      // The formats are signed too, so the browser can't widen them (no SVG).
      expect(sig).toMatchObject({
        cloudName: 'bb',
        apiKey: '123',
        folder: 'blushandbae/products',
        resourceType: 'image',
        allowedFormats: 'jpg,png,webp,avif,heic,gif',
      });
      expect(sig.signature).toBe(expected);

      // Videos: their own formats, products and website content only.
      const video = (await c.post('/api/admin/media/sign', { folder: 'products', kind: 'video' }))
        .body as MediaSignature;
      expect(video).toMatchObject({ resourceType: 'video', allowedFormats: 'mp4,mov,webm' });
      expect(video.signature).toBe(
        createHash('sha1')
          .update(
            `allowed_formats=mp4,mov,webm&folder=blushandbae/products&timestamp=${video.timestamp}shh`,
          )
          .digest('hex'),
      );
      const notProducts = await c.post('/api/admin/media/sign', {
        folder: 'categories',
        kind: 'video',
      });
      expect(notProducts.status).toBe(400);
    } finally {
      await withKeys.close();
    }
  });
});
