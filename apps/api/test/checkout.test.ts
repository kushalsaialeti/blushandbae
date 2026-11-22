import type { ProductDetail, QuoteResponse } from '@bb/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { orders, products, users, variants } from '../src/db/schema';
import { client, createTestApi, type TestApi } from './helpers';

let api: TestApi;
beforeAll(async () => {
  api = await createTestApi({
    pincode: (pincode) =>
      Promise.resolve(pincode === '110001' ? { pincode, city: 'New Delhi', state: 'Delhi' } : null),
  });
});
afterAll(async () => {
  await api.close();
});
afterEach(async () => {
  await api.setCheckout({});
});

async function variantId(slug: string, name?: string): Promise<string> {
  const res = await request(api.app).get(`/api/catalog/products/${slug}`);
  const p = (res.body as { product: ProductDetail }).product;
  const v = name ? p.variants.find((x) => x.name === name) : p.variants[0];
  if (!v) throw new Error(`no variant ${slug} ${name ?? ''}`);
  return v.id;
}

async function quote(body: object) {
  const res = await client(api.app).post('/api/checkout/quote', body);
  return { status: res.status, body: res.body as QuoteResponse, res };
}

const PIN = '500033';

describe('POST /checkout/quote', () => {
  it('prices from the database and ignores anything else the browser sends', async () => {
    const id = await variantId('bunny-plush-bag-charm');
    const { status, body } = await quote({
      items: [{ variantId: id, quantity: 2, price: 1 }],
      total: 1,
      pincode: PIN,
    });
    expect(status).toBe(200);
    expect(body.lines).toHaveLength(1);
    expect(body.lines[0]).toMatchObject({ unitPrice: 349_00, quantity: 2, lineTotal: 698_00 });
    expect(body.subtotal).toBe(698_00);
    // ₹698 < ₹799 → shipping ₹79; online saves ₹50; COD adds ₹39.
    expect(body.shippingFee).toBe(79_00);
    expect(body.freeShippingRemaining).toBe(101_00);
    expect(body.online).toEqual({ available: true, prepaidDiscount: 50_00, total: 727_00 });
    expect(body.cod).toMatchObject({ available: true, fee: 39_00, total: 816_00 });
    expect(body.selected).toEqual({ method: 'online', available: true, total: 727_00 });
  });

  it('gives free shipping at the threshold, after the coupon', async () => {
    const id = await variantId('personalised-name-tumbler-600ml', 'blush pink');
    const item = {
      variantId: id,
      quantity: 1,
      personalisation: { text: 'ananya', font: 'script' },
    };
    const plain = await quote({ items: [item] });
    expect(plain.body.subtotal).toBe(799_00);
    expect(plain.body.shippingFee).toBe(0);
    // HELLOBAE takes ₹100 off → ₹699, below ₹799 → shipping is charged again.
    const coupon = await quote({ items: [item], couponCode: 'hellobae' });
    expect(coupon.body.coupon).toMatchObject({
      status: 'applied',
      code: 'HELLOBAE',
      discount: 100_00,
    });
    expect(coupon.body.shippingFee).toBe(79_00);
  });

  it('adds the gift wrap fee when chosen', async () => {
    const id = await variantId('bunny-plush-bag-charm');
    const { body } = await quote({ items: [{ variantId: id, quantity: 1 }], giftWrap: true });
    expect(body.giftWrapFee).toBe(49_00);
    expect(body.online.total).toBe(349_00 + 79_00 + 49_00 - 50_00);
  });

  it('rejects unknown and first-order-only coupons with a reason', async () => {
    const id = await variantId('bunny-plush-bag-charm');
    const unknown = await quote({ items: [{ variantId: id, quantity: 1 }], couponCode: 'NOPE99' });
    expect(unknown.body.coupon).toMatchObject({ status: 'rejected', reason: 'not_found' });
    expect(unknown.body.couponDiscount).toBe(0);

    const phone = '9000000001';
    const [someone] = await api.db.select({ id: users.id }).from(users).limit(1);
    await api.db.insert(orders).values({
      number: 'BB90001',
      userId: someone?.id ?? null,
      customerName: 'past buyer',
      email: 'past@example.com',
      phone,
      shippingAddress: {
        name: 'past buyer',
        phone,
        line1: '1 test street',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: PIN,
      },
      status: 'delivered',
      paymentMethod: 'cod',
      subtotal: 100,
      total: 100,
    });
    const repeat = await quote({
      items: [{ variantId: id, quantity: 1 }],
      couponCode: 'HELLOBAE',
      phone,
    });
    expect(repeat.body.coupon).toMatchObject({ status: 'rejected', reason: 'first_order_only' });
  });

  it('reports line problems instead of changing the bag', async () => {
    const bunny = await variantId('bunny-plush-bag-charm');
    const tumbler = await variantId('personalised-name-tumbler-600ml', 'lilac');
    const missing = '00000000-0000-4000-8000-000000000001';
    await api.db.update(variants).set({ stock: 2 }).where(eq(variants.id, bunny));
    try {
      const { body } = await quote({
        items: [
          { variantId: bunny, quantity: 3 },
          { variantId: missing, quantity: 1 },
          { variantId: tumbler, quantity: 1 },
          {
            variantId: tumbler,
            quantity: 1,
            personalisation: { text: 'way too long a name', font: 'script' },
          },
        ],
      });
      expect(body.problems.map((p) => [p.index, p.code])).toEqual([
        [0, 'insufficient_stock'],
        [1, 'unavailable'],
        [2, 'personalisation_required'],
        [3, 'personalisation_invalid'],
      ]);
      expect(body.problems[0]?.available).toBe(2);
      expect(body.lines).toHaveLength(0);
      expect(body.subtotal).toBe(0);
    } finally {
      await api.db.update(variants).set({ stock: 22 }).where(eq(variants.id, bunny));
    }
  });

  it('counts stock across lines of the same variant', async () => {
    const lilac = await variantId('personalised-name-tumbler-600ml', 'lilac'); // stock 5
    const { body } = await quote({
      items: [
        { variantId: lilac, quantity: 3, personalisation: { text: 'ana', font: 'script' } },
        { variantId: lilac, quantity: 3, personalisation: { text: 'zoe', font: 'clean' } },
      ],
    });
    expect(body.lines.map((l) => l.index)).toEqual([0]);
    expect(body.problems).toEqual([
      expect.objectContaining({ index: 1, code: 'insufficient_stock', available: 2 }),
    ]);
  });

  it('hides drafts', async () => {
    const id = await variantId('teddy-20cm');
    await api.db.update(products).set({ status: 'draft' }).where(eq(products.slug, 'teddy-20cm'));
    try {
      const { body } = await quote({ items: [{ variantId: id, quantity: 1 }] });
      expect(body.problems[0]?.code).toBe('unavailable');
    } finally {
      await api.db
        .update(products)
        .set({ status: 'active' })
        .where(eq(products.slug, 'teddy-20cm'));
    }
  });

  it('validates the body and needs the client header', async () => {
    expect((await quote({ items: [] })).status).toBe(400);
    expect((await quote({ items: [{ variantId: 'x', quantity: 1 }] })).status).toBe(400);
    const id = await variantId('bunny-plush-bag-charm');
    expect((await quote({ items: [{ variantId: id, quantity: 11 }] })).status).toBe(400);
    const noHeader = await request(api.app)
      .post('/api/checkout/quote')
      .send({ items: [{ variantId: id, quantity: 1 }] });
    expect(noHeader.status).toBe(403);
    // A box that doesn't exist is reported as a problem, not priced.
    const boxes = await quote({
      giftBoxes: [{ boxId: id, wrapId: id, itemVariantIds: [id] }],
    });
    expect(boxes.status).toBe(200);
    expect(boxes.body.problems).toEqual([
      expect.objectContaining({ box: true, code: 'box_invalid' }),
    ]);
    expect(boxes.body.boxes).toEqual([]);
  });
});

describe('COD decision in the quote (section 11.2, every reason)', () => {
  const codFor = async (body: object) => (await quote(body)).body.cod;
  let one: { variantId: string; quantity: number }[];
  beforeAll(async () => {
    one = [{ variantId: await variantId('bunny-plush-bag-charm'), quantity: 1 }];
  });

  it('disabled', async () => {
    await api.setCheckout({ codEnabled: false });
    expect(await codFor({ items: one, pincode: PIN })).toMatchObject({
      available: false,
      reason: 'disabled',
    });
  });

  it('customer blocked (signed-in account)', async () => {
    const c = client(api.app);
    await c.post('/api/auth/register', {
      name: 'blocked bae',
      email: 'blocked@example.com',
      password: 'a-long-password-1',
    });
    await api.db
      .update(users)
      .set({ codBlocked: true })
      .where(eq(users.email, 'blocked@example.com'));
    const res = await c.post('/api/checkout/quote', { items: one, pincode: PIN });
    expect((res.body as QuoteResponse).cod).toMatchObject({
      available: false,
      reason: 'customer_blocked',
    });
  });

  it('RTO history (matched by phone)', async () => {
    const phone = '9000000002';
    await api.db.insert(orders).values({
      number: 'BB90002',
      customerName: 'rto',
      email: 'rto@example.com',
      phone,
      shippingAddress: {
        name: 'rto',
        phone,
        line1: '1 street',
        city: 'x',
        state: 'y',
        pincode: PIN,
      },
      status: 'rto',
      paymentMethod: 'cod',
      subtotal: 100,
      total: 100,
    });
    expect(await codFor({ items: one, pincode: PIN, phone })).toMatchObject({
      available: false,
      reason: 'rto_history',
    });
    await api.setCheckout({ codBlockAfterRto: false });
    expect((await codFor({ items: one, pincode: PIN, phone })).available).toBe(true);
  });

  it('first order must be prepaid when the owner says so', async () => {
    await api.setCheckout({ codFirstOrderAllowed: false });
    expect(await codFor({ items: one, pincode: PIN, phone: '9000000003' })).toMatchObject({
      available: false,
      reason: 'first_order',
    });
  });

  it('below the minimum and above the maximum (amount to collect)', async () => {
    await api.setCheckout({ codMinOrder: 500_00 });
    expect(await codFor({ items: one, pincode: PIN })).toMatchObject({
      available: false,
      reason: 'below_minimum',
    });
    await api.setCheckout({});
    const many = [{ variantId: one[0]?.variantId ?? '', quantity: 10 }];
    expect(await codFor({ items: many, pincode: PIN })).toMatchObject({
      available: false,
      reason: 'above_maximum',
    });
  });

  it('pincode missing and pincode not allowed', async () => {
    expect(await codFor({ items: one })).toMatchObject({
      available: false,
      reason: 'pincode_missing',
    });
    await api.setCheckout({ codPincodeMode: 'block', codPincodes: ['500*'] });
    expect(await codFor({ items: one, pincode: PIN })).toMatchObject({
      available: false,
      reason: 'pincode_not_allowed',
    });
    expect((await codFor({ items: one, pincode: '110001' })).available).toBe(true);
  });

  it('online payments switched off', async () => {
    await api.setCheckout({ onlinePaymentsEnabled: false });
    const { body } = await quote({ items: one, pincode: PIN, paymentMethod: 'online' });
    expect(body.online.available).toBe(false);
    expect(body.selected).toMatchObject({ method: 'online', available: false });
  });
});

describe('GET /checkout/pincode/:pincode', () => {
  it('fills city and state, or 404 so the shopper types them', async () => {
    const ok = await request(api.app).get('/api/checkout/pincode/110001');
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ pincode: '110001', city: 'New Delhi', state: 'Delhi' });
    expect((await request(api.app).get('/api/checkout/pincode/560001')).status).toBe(404);
    expect((await request(api.app).get('/api/checkout/pincode/12345')).status).toBe(400);
  });
});
