import type {
  AccountOrderDetail,
  AccountOrderSummary,
  CreateOrderResponse,
  Paged,
  ProductDetail,
  ReviewsResponse,
  SavedAddress,
  Permission,
} from '@bb/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/lib/auth';
import { orders, products, users } from '../src/db/schema';
import { orderConfirmationEmail, passwordResetEmail, resendSender } from '../src/services/notify';
import { client, createTestApi, errorOf, TEST_OWNER, type TestApi } from './helpers';

let api: TestApi;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(async () => {
  await api.close();
});

let n = 0;
async function signUp() {
  n += 1;
  const c = client(api.app);
  const email = `bae${n}@example.com`;
  const res = await c.post('/api/auth/register', {
    name: 'riya sharma',
    email,
    password: 'a-long-password-1',
  });
  expect(res.status).toBe(201);
  return { c, email };
}

async function variant(slug: string) {
  const res = await request(api.app).get(`/api/catalog/products/${slug}`);
  const p = (res.body as { product: ProductDetail }).product;
  return { productId: p.id, variantId: p.variants[0]?.id ?? '' };
}

const address = {
  name: 'riya sharma',
  phone: '9876543210',
  line1: '4b rose residency, jubilee hills',
  city: 'Hyderabad',
  state: 'Telangana',
  pincode: '500033',
};

async function codOrder(c: ReturnType<typeof client>, slug = 'cherry-bow-keychain') {
  const { variantId } = await variant(slug);
  const res = await c.post('/api/orders', {
    items: [{ variantId, quantity: 1 }],
    paymentMethod: 'cod',
    contact: { name: 'riya sharma', phone: '9876543210', email: 'riya@example.com' },
    shippingAddress: address,
  });
  expect(res.status).toBe(201);
  return res.body as CreateOrderResponse;
}

describe('the account needs a session', () => {
  it('answers 401 without one, and after the account is disabled', async () => {
    expect((await request(api.app).get('/api/me/orders')).status).toBe(401);
    const { c, email } = await signUp();
    expect((await c.get('/api/me/orders')).status).toBe(200);
    await api.db.update(users).set({ status: 'disabled' }).where(eq(users.email, email));
    const res = await c.get('/api/me/orders');
    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('session_expired');
  });
});

describe('orders', () => {
  it('lists only my orders, newest first, and opens their detail', async () => {
    const a = await signUp();
    const b = await signUp();
    const first = await codOrder(a.c);
    const second = await codOrder(a.c, 'velvet-scrunchies-set-of-5');
    await codOrder(b.c);

    const list = (await a.c.get('/api/me/orders')).body as Paged<AccountOrderSummary>;
    expect(list.total).toBe(2);
    expect(list.items.map((o) => o.number)).toEqual([second.order.number, first.order.number]);
    expect(list.items[0]).toMatchObject({ itemCount: 1, preview: ['Velvet Scrunchies, Set of 5'] });

    const detail = (await a.c.get(`/api/me/orders/${first.order.number}`))
      .body as AccountOrderDetail;
    expect(detail.order.full?.items[0]?.productName).toBe('Cherry Bow Keychain');
    expect(detail.reviewable).toEqual([]); // not delivered yet

    expect((await b.c.get(`/api/me/orders/${first.order.number}`)).status).toBe(404);
  });

  it('emails the confirmation for COD at once and for online orders once paid', async () => {
    const a = await signUp();
    const before = api.confirmations.length;
    const cod = await codOrder(a.c);
    expect(api.confirmations.slice(before)).toEqual([
      expect.objectContaining({ orderNumber: cod.order.number, paymentMethod: 'cod' }),
    ]);
    expect(api.confirmations.at(-1)?.orderUrl).toMatch(
      new RegExp(`/orders/${cod.order.number}/success\\?t=`),
    );

    const { variantId } = await variant('lip-oil-rosewood');
    const placed = (
      await a.c.post('/api/orders', {
        items: [{ variantId, quantity: 1 }],
        paymentMethod: 'online',
        contact: { name: 'riya sharma', phone: '9876543210', email: 'riya@example.com' },
        shippingAddress: address,
      })
    ).body as CreateOrderResponse;
    const count = api.confirmations.length;
    expect(count).toBe(before + 1); // nothing until paid
    const g = placed.payment?.gatewayOrderId ?? '';
    const paid = (
      await a.c.post('/api/payments/mock/pay', { gatewayOrderId: g, outcome: 'success' })
    ).body as { gatewayPaymentId: string; signature: string };
    await a.c.post('/api/payments/verify', {
      orderNumber: placed.order.number,
      gatewayOrderId: g,
      gatewayPaymentId: paid.gatewayPaymentId,
      signature: paid.signature,
    });
    expect(api.confirmations.length).toBe(count + 1);
    expect(api.confirmations.at(-1)).toMatchObject({ paymentMethod: 'online' });
  });
});

describe('addresses', () => {
  it('keeps exactly one default, and reassigns it when the default is deleted', async () => {
    const { c } = await signUp();
    const first = (await c.post('/api/me/addresses', address)).body as {
      addresses: SavedAddress[];
    };
    expect(first.addresses).toHaveLength(1);
    expect(first.addresses[0]?.isDefault).toBe(true);

    const second = (
      await c.post('/api/me/addresses', {
        ...address,
        line1: '9 lake view, banjara hills',
        isDefault: true,
      })
    ).body as { addresses: SavedAddress[] };
    expect(second.addresses.filter((a) => a.isDefault).map((a) => a.line1)).toEqual([
      '9 lake view, banjara hills',
    ]);

    const defaultId = second.addresses.find((a) => a.isDefault)?.id ?? '';
    const edited = (
      await c.agent
        .put(`/api/me/addresses/${defaultId}`)
        .set('x-bb-client', 'web')
        .send({ ...address, line1: '10 lake view, banjara hills', isDefault: true })
    ).body as { addresses: SavedAddress[] };
    expect(edited.addresses[0]?.line1).toBe('10 lake view, banjara hills');

    const after = (await c.agent.delete(`/api/me/addresses/${defaultId}`).set('x-bb-client', 'web'))
      .body as { addresses: SavedAddress[] };
    expect(after.addresses).toHaveLength(1);
    expect(after.addresses[0]?.isDefault).toBe(true);

    const other = await signUp();
    const foreign = await other.c.agent
      .delete(`/api/me/addresses/${after.addresses[0]?.id ?? ''}`)
      .set('x-bb-client', 'web');
    expect(foreign.status).toBe(404);
    expect((await c.post('/api/me/addresses', { ...address, pincode: '12' })).status).toBe(400);
  });
});

describe('wishlist', () => {
  it('saves, removes and merges the guest wishlist (unknown and hidden products skipped)', async () => {
    const { c } = await signUp();
    const bunny = await variant('bunny-plush-bag-charm');
    const teddy = await variant('teddy-20cm');
    const tumbler = await variant('glass-can-tumbler-bamboo-lid');

    await c.post('/api/me/wishlist', { productId: bunny.productId });
    await c.post('/api/me/wishlist', { productId: bunny.productId }); // idempotent
    await api.db.update(products).set({ status: 'draft' }).where(eq(products.id, teddy.productId));
    try {
      const merged = (
        await c.post('/api/me/wishlist/merge', {
          productIds: [tumbler.productId, teddy.productId, '00000000-0000-4000-8000-000000000009'],
        })
      ).body as { productIds: string[] };
      expect(merged.productIds.sort()).toEqual([bunny.productId, tumbler.productId].sort());
    } finally {
      await api.db
        .update(products)
        .set({ status: 'active' })
        .where(eq(products.id, teddy.productId));
    }
    const removed = (
      await c.agent.delete(`/api/me/wishlist/${bunny.productId}`).set('x-bb-client', 'web')
    ).body as { productIds: string[] };
    expect(removed.productIds).toEqual([tumbler.productId]);
  });
});

describe('profile and password', () => {
  it('updates the profile', async () => {
    const { c } = await signUp();
    const res = await c.agent
      .patch('/api/me/profile')
      .set('x-bb-client', 'web')
      .send({ name: 'riya s', phone: '+91 98765 43210' });
    expect(res.body).toMatchObject({ user: { name: 'riya s', phone: '9876543210' } });
  });

  it('changes the password, keeps this device signed in and signs out every other', async () => {
    const { c, email } = await signUp();
    const other = client(api.app);
    await other.post('/api/auth/login', { email, password: 'a-long-password-1' });
    expect((await other.get('/api/me/orders')).status).toBe(200);

    const wrong = await c.post('/api/me/password', {
      currentPassword: 'nope-nope-nope',
      newPassword: 'another-long-password',
    });
    expect(wrong.status).toBe(400);
    expect(errorOf(wrong).fields?.currentPassword).toBeDefined();

    const ok = await c.post('/api/me/password', {
      currentPassword: 'a-long-password-1',
      newPassword: 'another-long-password',
    });
    expect(ok.status).toBe(200);
    expect((await c.get('/api/me/orders')).status).toBe(200);
    expect((await other.get('/api/me/orders')).status).toBe(401);
    const login = await client(api.app).post('/api/auth/login', {
      email,
      password: 'another-long-password',
    });
    expect(login.status).toBe(200);
  });
});

describe('reviews', () => {
  async function adminAgent(permissions?: Permission[]) {
    const c = client(api.app);
    if (permissions) {
      const email = `admin${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`;
      await api.db.insert(users).values({
        email,
        name: 'team',
        role: 'admin',
        permissions,
        passwordHash: await hashPassword('admin-password-12'),
      });
      await c.post('/api/admin/auth/login', { email, password: 'admin-password-12' });
    } else {
      await c.post('/api/admin/auth/login', {
        email: TEST_OWNER.email,
        password: TEST_OWNER.password,
      });
    }
    return c;
  }

  it('only delivered items can be reviewed, once; reviews go public after approval', async () => {
    const { c } = await signUp();
    const placed = await codOrder(c, 'mini-rose-perfume-10ml');
    const { productId } = await variant('mini-rose-perfume-10ml');
    const detail = async () =>
      (await c.get(`/api/me/orders/${placed.order.number}`)).body as AccountOrderDetail;

    await api.db
      .update(orders)
      .set({ status: 'delivered' })
      .where(eq(orders.number, placed.order.number));
    const [item] = (await detail()).reviewable;
    expect(item).toMatchObject({ productName: 'Mini Rose Perfume, 10 ml', review: null });

    const review = {
      orderItemId: item?.orderItemId,
      rating: 5,
      title: 'smells like a garden',
      body: 'Lasts all day and the bottle is so pretty on my desk.',
    };
    const created = await c.post('/api/me/reviews', review);
    expect(created.status).toBe(201);
    expect((await c.post('/api/me/reviews', review)).status).toBe(409);
    expect((await detail()).reviewable[0]?.review).toEqual({ status: 'pending', rating: 5 });

    const publicBefore = (await request(api.app).get(`/api/products/${productId}/reviews`))
      .body as ReviewsResponse;
    expect(publicBefore.reviews).toEqual([]);

    // Moderation needs the reviews permission: orders or products alone isn't enough.
    const ordersOnly = await adminAgent(['orders']);
    expect((await ordersOnly.get('/api/admin/reviews')).status).toBe(403);
    const productsOnly = await adminAgent(['products']);
    expect((await productsOnly.get('/api/admin/reviews')).status).toBe(403);
    const moderator = await adminAgent(['reviews']);
    expect((await moderator.get('/api/admin/reviews')).status).toBe(200);

    const owner = await adminAgent();
    const queue = (await owner.get('/api/admin/reviews?status=pending')).body as {
      items: { id: string; productName: string; author: string }[];
    };
    const mine = queue.items.find((r) => r.productName === 'Mini Rose Perfume, 10 ml');
    expect(mine?.author).toBe('riya');
    const approve = await owner.agent
      .patch(`/api/admin/reviews/${mine?.id ?? ''}`)
      .set('x-bb-client', 'web')
      .send({ status: 'approved' });
    expect(approve.status).toBe(200);

    const after = (await request(api.app).get(`/api/products/${productId}/reviews`))
      .body as ReviewsResponse;
    expect(after.summary).toEqual({ average: 5, count: 1, distribution: [0, 0, 0, 0, 1] });
    expect(after.reviews[0]).toMatchObject({ title: 'smells like a garden', author: 'riya' });
    const product = (await request(api.app).get('/api/catalog/products/mini-rose-perfume-10ml'))
      .body as { product: ProductDetail };
    expect(product.product.rating).toEqual({ average: 5, count: 1 });
  });

  it('refuses reviews before delivery, for other people’s items and with outside photos', async () => {
    const { c } = await signUp();
    const placed = await codOrder(c, 'rose-gold-teardrop-studs');
    const [o] = await api.db.select().from(orders).where(eq(orders.number, placed.order.number));
    const detail = await api.db.query.orderItems.findFirst({
      where: (t, { eq: e }) => e(t.orderId, o?.id ?? ''),
    });
    const body = {
      orderItemId: detail?.id,
      rating: 4,
      title: 'pretty',
      body: 'Small and sweet, exactly like the photos.',
    };
    const early = await c.post('/api/me/reviews', body);
    expect(early.status).toBe(409);
    expect(errorOf(early).code).toBe('not_delivered');

    await api.db
      .update(orders)
      .set({ status: 'delivered' })
      .where(eq(orders.id, o?.id ?? ''));
    const stranger = await signUp();
    expect((await stranger.c.post('/api/me/reviews', body)).status).toBe(404);
    const photos = await c.post('/api/me/reviews', {
      ...body,
      photos: ['https://example.com/a.jpg'],
    });
    expect(photos.status).toBe(400);
  });
});

describe('email messages', () => {
  it('build the reset and order emails, and send through Resend', async () => {
    const reset = passwordResetEmail({
      to: 'a@example.com',
      name: 'riya',
      resetUrl: 'https://x.test/r?token=1',
    });
    expect(reset.text).toContain('https://x.test/r?token=1');
    const order = orderConfirmationEmail({
      to: 'a@example.com',
      name: 'riya <script>',
      orderNumber: 'BB10001',
      total: 46_700,
      paymentMethod: 'cod',
      orderUrl: 'https://x.test/o',
    });
    expect(order.subject).toBe('Order BB10001 is confirmed ♡');
    expect(order.text).toContain('₹467');
    expect(order.html).not.toContain('<script>');

    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const send = resendSender('re_key', 'blush & bae <hello@example.com>', (url, init) => {
      calls.push({ url: url instanceof Request ? url.url : url.toString(), init });
      return Promise.resolve(Response.json({ id: 'email_1' }));
    });
    await send(order);
    expect(calls[0]?.url).toBe('https://api.resend.com/emails');
    expect(new Headers(calls[0]?.init?.headers).get('authorization')).toBe('Bearer re_key');
    const failing = resendSender('re_key', 'x@example.com', () =>
      Promise.resolve(new Response('{}', { status: 422 })),
    );
    await expect(failing(order)).rejects.toThrow(/Resend refused/);
  });
});
