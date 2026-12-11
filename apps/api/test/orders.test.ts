import type {
  CreateOrderResponse,
  OrderView,
  PaymentResultResponse,
  ProductDetail,
  QuoteResponse,
} from '@bb/shared';
import { count, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { coupons, orderEvents, orders, variants } from '../src/db/schema';
import { confirmPayment, expireOrders } from '../src/services/orders';
import {
  createMockProvider,
  hmacHex,
  mockSecrets,
  paymentSignature,
  PaymentGatewayError,
} from '../src/services/payments';
import { client, createTestApi, errorOf, shopper, type TestApi } from './helpers';

let api: TestApi;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(async () => {
  await api.close();
});

async function variantOf(slug: string, name?: string) {
  const res = await request(api.app).get(`/api/catalog/products/${slug}`);
  const p = (res.body as { product: ProductDetail }).product;
  const v = name ? p.variants.find((x) => x.name === name) : p.variants[0];
  if (!v) throw new Error(`no variant ${slug}`);
  return v;
}

async function stockOf(variantId: string): Promise<number> {
  const [v] = await api.db
    .select({ stock: variants.stock })
    .from(variants)
    .where(eq(variants.id, variantId));
  return v?.stock ?? -1;
}

async function couponUses(): Promise<number> {
  const [c] = await api.db
    .select({ n: coupons.usedCount })
    .from(coupons)
    .where(eq(coupons.code, 'HELLOBAE'));
  return c?.n ?? -1;
}

async function orderCount(): Promise<number> {
  const [r] = await api.db.select({ n: count() }).from(orders);
  return r?.n ?? 0;
}

let phoneSeq = 9100000000;
function orderBody(
  items: { variantId: string; quantity: number; personalisation?: object }[],
  extra: Record<string, unknown> = {},
) {
  phoneSeq += 1;
  const phone = String(phoneSeq);
  // A new phone and email per order: each one is a different shopper to the coupon rules.
  return {
    items,
    paymentMethod: 'online',
    contact: { name: 'ananya rao', phone, email: `ananya.${phone}@example.com` },
    shippingAddress: {
      name: 'ananya rao',
      phone,
      line1: '12 rose lane, banjara hills',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500033',
    },
    ...extra,
  };
}

type Shopper = Awaited<ReturnType<typeof shopper>>;

/** Places an order as `who` (default: a new signed-in shopper, so coupon rules see a stranger). */
const place = async (body: object, who?: Shopper) => {
  const c = who ?? (await shopper(api.app));
  const res = await c.post('/api/orders', body);
  return { status: res.status, body: res.body as CreateOrderResponse, res, c };
};

const signFor = (gatewayOrderId: string, paymentId: string) =>
  paymentSignature(mockSecrets(api.env).keySecret, gatewayOrderId, paymentId);

/** Pays through the mock gateway (a real, captured payment), signed like Razorpay Checkout. */
async function payNow(c: Shopper, gatewayOrderId: string) {
  const res = await c.post('/api/payments/mock/pay', { gatewayOrderId, outcome: 'success' });
  return res.body as { gatewayPaymentId: string; signature: string };
}

async function webhook(body: object, eventId: string, signature?: string) {
  const raw = JSON.stringify(body);
  return request(api.app)
    .post('/api/payments/webhook')
    .set('content-type', 'application/json')
    .set('x-razorpay-event-id', eventId)
    .set('x-razorpay-signature', signature ?? hmacHex(mockSecrets(api.env).webhookSecret, raw))
    .send(raw);
}

const captured = (gatewayOrderId: string, amount: number, paymentId = 'pay_webhook_1') => ({
  event: 'payment.captured',
  payload: {
    payment: {
      entity: {
        id: paymentId,
        order_id: gatewayOrderId,
        amount,
        currency: 'INR',
        status: 'captured',
        method: 'upi',
      },
    },
  },
});

describe('cash on delivery', () => {
  it('confirms at once, takes the stock and counts the coupon', async () => {
    const v = await variantOf('glass-can-tumbler-bamboo-lid');
    const before = await stockOf(v.id);
    const uses = await couponUses();
    const { status, body } = await place(
      orderBody([{ variantId: v.id, quantity: 2 }], {
        paymentMethod: 'cod',
        couponCode: 'HELLOBAE',
        giftWrap: true,
        giftNote: 'happy 21st, bestie',
      }),
    );
    expect(status).toBe(201);
    expect(body.order.status).toBe('confirmed');
    expect(body.payment).toBeNull();
    // 2 × ₹549 = ₹1,098 − ₹100 = ₹998 (free shipping) + ₹49 wrap + ₹39 COD fee.
    expect(body.order.total).toBe(998_00 + 49_00 + 39_00);
    expect(await stockOf(v.id)).toBe(before - 2);
    expect(await couponUses()).toBe(uses + 1);

    const view = await request(api.app).get(
      `/api/orders/${body.order.number}?t=${body.accessToken}`,
    );
    expect(view.status).toBe(200);
    const o = (view.body as { order: OrderView }).order;
    expect(o.full?.items).toEqual([
      expect.objectContaining({ productName: 'Glass Can Tumbler with Bamboo Lid', quantity: 2 }),
    ]);
    expect(o.full?.giftNote).toBe('happy 21st, bestie');
    expect(o.full?.codFee).toBe(39_00);
    expect(o.timeline[0]).toMatchObject({ status: 'confirmed' });
    expect(o.timeline[0]?.at).not.toBeNull();
  });

  it('refuses COD when the rules say no, with the reason', async () => {
    const v = await variantOf('bunny-plush-bag-charm');
    const n = await orderCount();
    const res = await place(
      orderBody([{ variantId: v.id, quantity: 10 }], { paymentMethod: 'cod' }),
    );
    expect(res.status).toBe(422);
    expect(errorOf(res.res)).toMatchObject({
      code: 'cod_unavailable',
      details: { reason: 'above_maximum' },
    });
    expect(await orderCount()).toBe(n);
  });
});

describe('order access', () => {
  it('opens with the token or by number + phone (no address), never by number alone', async () => {
    const v = await variantOf('cherry-bow-keychain');
    const body = orderBody([{ variantId: v.id, quantity: 1 }], { paymentMethod: 'cod' });
    const { body: created, c: owner } = await place(body);
    const number = created.order.number;
    // The shopper who placed it can open it without the token.
    expect((await owner.get(`/api/orders/${number}`)).status).toBe(200);

    expect((await request(api.app).get(`/api/orders/${number}`)).status).toBe(404);
    expect((await request(api.app).get(`/api/orders/${number}?t=${'x'.repeat(40)}`)).status).toBe(
      404,
    );
    // A token for another order does not open this one.
    const other = await place(
      orderBody([{ variantId: v.id, quantity: 1 }], { paymentMethod: 'cod' }),
    );
    expect(
      (await request(api.app).get(`/api/orders/${number}?t=${other.body.accessToken}`)).status,
    ).toBe(404);

    const tracked = await client(api.app).post('/api/orders/track', {
      number: number.toLowerCase(),
      phone: `+91 ${body.contact.phone}`,
    });
    expect(tracked.status).toBe(200);
    const view = (tracked.body as { order: OrderView }).order;
    expect(view.status).toBe('confirmed');
    expect(view.full).toBeNull();

    const wrong = await client(api.app).post('/api/orders/track', {
      number,
      phone: '9999999999',
    });
    expect(wrong.status).toBe(404);
  });
});

describe('online payment', () => {
  it('reserves stock, waits for payment, then confirms on a valid signature (idempotent)', async () => {
    const v = await variantOf('mini-pearl-handle-bag');
    const before = await stockOf(v.id);
    const uses = await couponUses();
    const { status, body, c } = await place(
      orderBody([{ variantId: v.id, quantity: 1 }], { couponCode: 'HELLOBAE' }),
    );
    expect(status).toBe(201);
    expect(body.order.status).toBe('pending_payment');
    expect(body.payment).toMatchObject({ provider: 'mock', keyId: 'mock', currency: 'INR' });
    expect(body.payment?.amount).toBe(body.order.total);
    expect(await stockOf(v.id)).toBe(before - 1);
    expect(await couponUses()).toBe(uses); // not until confirmed

    const gatewayOrderId = body.payment?.gatewayOrderId ?? '';
    const paid = await payNow(c, gatewayOrderId);
    const pay = {
      orderNumber: body.order.number,
      gatewayOrderId,
      gatewayPaymentId: paid.gatewayPaymentId,
      signature: paid.signature,
    };
    // Someone else can't verify (or even see) this shopper's payment.
    expect((await (await shopper(api.app)).post('/api/payments/verify', pay)).status).toBe(404);
    expect((await client(api.app).post('/api/payments/verify', pay)).status).toBe(401);
    const ok = await c.post('/api/payments/verify', pay);
    expect(ok.status).toBe(200);
    expect((ok.body as PaymentResultResponse).order).toMatchObject({
      status: 'confirmed',
      paymentStatus: 'paid',
    });
    expect(await couponUses()).toBe(uses + 1);

    // A repeat (double click, then the webhook) changes nothing.
    expect((await c.post('/api/payments/verify', pay)).status).toBe(200);
    const late = await webhook(
      captured(gatewayOrderId, body.order.total, paid.gatewayPaymentId),
      'evt_dup_1',
    );
    expect(late.body).toEqual({ ok: true, duplicate: false });
    expect(await couponUses()).toBe(uses + 1);
    expect(await stockOf(v.id)).toBe(before - 1);

    const retry = await c.post(`/api/orders/${body.order.number}/pay`);
    expect(retry.status).toBe(409);
  });

  it('rejects a tampered signature and leaves the order unpaid', async () => {
    const v = await variantOf('zari-potli-bag');
    const { body, c } = await place(orderBody([{ variantId: v.id, quantity: 1 }]));
    const verify = (b: object) => c.post('/api/payments/verify', b);
    const gatewayOrderId = body.payment?.gatewayOrderId ?? '';
    const good = signFor(gatewayOrderId, 'pay_999');
    const tampered = `${good.slice(0, -1)}${good.endsWith('0') ? '1' : '0'}`;
    const res = await verify({
      orderNumber: body.order.number,
      gatewayOrderId,
      gatewayPaymentId: 'pay_999',
      signature: tampered,
    });
    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('invalid_signature');
    // A signature for another payment ID is just as wrong.
    const swapped = await verify({
      orderNumber: body.order.number,
      gatewayOrderId,
      gatewayPaymentId: 'pay_other',
      signature: good,
    });
    expect(swapped.status).toBe(400);
    const [o] = await api.db.select().from(orders).where(eq(orders.number, body.order.number));
    expect(o).toMatchObject({ status: 'pending_payment', paymentStatus: 'pending' });
  });

  it('lets the shopper retry with the same gateway order, and records failed attempts', async () => {
    const v = await variantOf('blush-leather-strap-watch');
    const { body, c } = await place(orderBody([{ variantId: v.id, quantity: 1 }]));
    const retry = await c.post(`/api/orders/${body.order.number}/pay`);
    expect(retry.status).toBe(200);
    expect((retry.body as { payment: { gatewayOrderId: string } }).payment.gatewayOrderId).toBe(
      body.payment?.gatewayOrderId,
    );
    // Only its shopper can pay it: a guest must sign in, another shopper gets nothing.
    expect((await client(api.app).post(`/api/orders/${body.order.number}/pay`)).status).toBe(401);
    const stranger = await shopper(api.app);
    expect((await stranger.post(`/api/orders/${body.order.number}/pay`)).status).toBe(404);

    const failed = await c.post('/api/payments/failed', {
      orderNumber: body.order.number,
      reason: 'card declined',
    });
    expect(failed.status).toBe(200);
    const events = await api.db
      .select({ type: orderEvents.type })
      .from(orderEvents)
      .innerJoin(orders, eq(orders.id, orderEvents.orderId))
      .where(eq(orders.number, body.order.number));
    expect(events.map((e) => e.type)).toContain('payment_failed');
    const notYours = await stranger.post('/api/payments/failed', {
      orderNumber: body.order.number,
    });
    expect(notYours.status).toBe(404);
  });

  it('the mock gateway signs a payment the real verify path accepts', async () => {
    const v = await variantOf('crystal-ear-cuff');
    const { body, c } = await place(orderBody([{ variantId: v.id, quantity: 1 }]));
    const gatewayOrderId = body.payment?.gatewayOrderId ?? '';
    const declined = await c.post('/api/payments/mock/pay', {
      gatewayOrderId,
      outcome: 'failure',
    });
    expect(declined.body).toMatchObject({ failed: true });
    const paid = await c.post('/api/payments/mock/pay', {
      gatewayOrderId,
      outcome: 'success',
    });
    const sig = paid.body as { gatewayPaymentId: string; signature: string };
    const res = await c.post('/api/payments/verify', {
      orderNumber: body.order.number,
      gatewayOrderId,
      gatewayPaymentId: sig.gatewayPaymentId,
      signature: sig.signature,
    });
    expect(res.status).toBe(200);
  });

  it('cancels the order and restocks when the gateway is down', async () => {
    const down = await createTestApi({
      payments: {
        ...createMockProvider(api.env),
        createOrder: () => Promise.reject(new PaymentGatewayError('down')),
      },
    });
    try {
      const res = await request(down.app).get('/api/catalog/products/teddy-20cm');
      const v = (res.body as { product: ProductDetail }).product.variants[0];
      const id = v?.id ?? '';
      const [before] = await down.db.select().from(variants).where(eq(variants.id, id));
      const placed = await (
        await shopper(down.app)
      ).post('/api/orders', orderBody([{ variantId: id, quantity: 1 }]));
      expect(placed.status).toBe(502);
      expect(errorOf(placed).code).toBe('payment_gateway');
      const [after] = await down.db.select().from(variants).where(eq(variants.id, id));
      expect(after?.stock).toBe(before?.stock);
      const [o] = await down.db.select().from(orders);
      expect(o).toMatchObject({ status: 'cancelled', paymentStatus: 'failed' });
    } finally {
      await down.close();
    }
  });
});

describe('webhook', () => {
  it('confirms an order, ignores a duplicate event and rejects a bad signature', async () => {
    const v = await variantOf('rose-gold-petite-mesh-watch');
    const uses = await couponUses();
    const { body } = await place(
      orderBody([{ variantId: v.id, quantity: 1 }], { couponCode: 'HELLOBAE' }),
    );
    const gatewayOrderId = body.payment?.gatewayOrderId ?? '';
    const event = captured(gatewayOrderId, body.order.total);

    const bad = await webhook(event, 'evt_bad', 'f'.repeat(64));
    expect(bad.status).toBe(400);

    const first = await webhook(event, 'evt_1');
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ ok: true, duplicate: false });
    const second = await webhook(event, 'evt_1');
    expect(second.body).toEqual({ ok: true, duplicate: true });

    const [o] = await api.db.select().from(orders).where(eq(orders.number, body.order.number));
    expect(o).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    expect(await couponUses()).toBe(uses + 1);
  });

  it('never confirms for a different amount', async () => {
    const v = await variantOf('heart-locket-bracelet');
    const { body } = await place(orderBody([{ variantId: v.id, quantity: 1 }]));
    const gatewayOrderId = body.payment?.gatewayOrderId ?? '';
    const res = await webhook(captured(gatewayOrderId, 1_00), 'evt_amount');
    expect(res.status).toBe(200);
    const [o] = await api.db.select().from(orders).where(eq(orders.number, body.order.number));
    expect(o?.status).toBe('pending_payment');
  });

  it('needs no client header (Razorpay sends none)', async () => {
    const res = await webhook({ event: 'payment.authorized', payload: {} }, 'evt_other');
    expect(res.status).toBe(200);
  });
});

describe('stock and totals', () => {
  it('creates nothing when the last unit is gone, and says which item', async () => {
    const v = await variantOf('kitkat-mini-bouquet');
    await api.db.update(variants).set({ stock: 1 }).where(eq(variants.id, v.id));
    const first = await place(
      orderBody([{ variantId: v.id, quantity: 1 }], { paymentMethod: 'cod' }),
    );
    expect(first.status).toBe(201);
    const n = await orderCount();
    const second = await place(
      orderBody([{ variantId: v.id, quantity: 1 }], { paymentMethod: 'cod' }),
    );
    expect(second.status).toBe(409);
    expect(errorOf(second.res)).toMatchObject({
      code: 'bag_changed',
      details: { problems: [expect.objectContaining({ code: 'out_of_stock', index: 0 })] },
    });
    expect(await orderCount()).toBe(n);
    expect(await stockOf(v.id)).toBe(0);
  });

  it('refuses to charge a total the shopper was not shown', async () => {
    const v = await variantOf('lip-oil-rosewood');
    const before = await stockOf(v.id);
    const res = await place(orderBody([{ variantId: v.id, quantity: 1 }], { expectedTotal: 1_00 }));
    expect(res.status).toBe(409);
    expect(errorOf(res.res).code).toBe('total_changed');
    expect(await stockOf(v.id)).toBe(before);
  });
});

describe('expiry sweeper', () => {
  it('cancels unpaid orders after the window, marks the payment failed and restocks', async () => {
    const v = await variantOf('velvet-scrunchies-set-of-5');
    const before = await stockOf(v.id);
    const { body, c } = await place(orderBody([{ variantId: v.id, quantity: 2 }]));
    expect(await stockOf(v.id)).toBe(before - 2);

    expect(await expireOrders(api.db, new Date())).toBe(0); // window still open
    const later = new Date(Date.now() + 31 * 60_000);
    expect(await expireOrders(api.db, later)).toBeGreaterThanOrEqual(1);
    const [o] = await api.db.select().from(orders).where(eq(orders.number, body.order.number));
    expect(o).toMatchObject({ status: 'cancelled', paymentStatus: 'failed' });
    expect(await stockOf(v.id)).toBe(before);

    const retry = await c.post(`/api/orders/${body.order.number}/pay`);
    expect(retry.status).toBe(409);
  });

  it('revives an expired order when its payment arrives late and stock is still there', async () => {
    const v = await variantOf('pearl-hair-clips-set-of-4');
    const { body, c } = await place(orderBody([{ variantId: v.id, quantity: 1 }]));
    const gatewayOrderId = body.payment?.gatewayOrderId ?? '';
    const paid = await payNow(c, gatewayOrderId);
    // No reconciliation here: the payment lands only after the order expired.
    await expireOrders(api.db, new Date(Date.now() + 31 * 60_000));
    const before = await stockOf(v.id);
    const res = await c.post('/api/payments/verify', {
      orderNumber: body.order.number,
      gatewayOrderId,
      ...paid,
    });
    expect(res.status).toBe(200);
    expect((res.body as PaymentResultResponse).order.status).toBe('confirmed');
    expect(await stockOf(v.id)).toBe(before - 1);
  });

  it('keeps a late-paid order cancelled (flagged for a refund) when the stock is gone', async () => {
    const v = await variantOf('kundan-mini-jhumkis');
    const { body } = await place(orderBody([{ variantId: v.id, quantity: 1 }]));
    await expireOrders(api.db, new Date(Date.now() + 31 * 60_000));
    await api.db.update(variants).set({ stock: 0 }).where(eq(variants.id, v.id));
    const gatewayOrderId = body.payment?.gatewayOrderId ?? '';
    const outcome = await confirmPayment(api.db, { gatewayOrderId }, 'pay_late_2', 'webhook');
    expect(outcome.outcome).toBe('paid_after_cancel');
    expect(outcome.order).toMatchObject({ status: 'cancelled', paymentStatus: 'paid' });
    expect(await stockOf(v.id)).toBe(0);
  });
});

describe('e2e test hooks', () => {
  it('exist only when E2E_TEST_HOOKS is on', async () => {
    expect((await client(api.app).post('/api/test-hooks/reset')).status).toBe(404);
    const hooked = await createTestApi({ seed: false, env: { E2E_TEST_HOOKS: 'true' } });
    try {
      expect((await client(hooked.app).post('/api/test-hooks/settings/reset')).status).toBe(200);
    } finally {
      await hooked.close();
    }
  });
});

describe('coupon limits', () => {
  const quoteFor = async (code: string, variantId: string, who: { phone: string; email: string }) =>
    (
      await client(api.app).post('/api/checkout/quote', {
        items: [{ variantId, quantity: 1 }],
        couponCode: code,
        paymentMethod: 'online',
        ...who,
      })
    ).body as QuoteResponse;

  it('counts unpaid orders against the cap, and frees the use when one expires', async () => {
    await api.db.insert(coupons).values({ code: 'CAPONE', type: 'flat', value: 50_00, maxUses: 1 });
    const v = await variantOf('cherry-bow-keychain');
    const first = await place(
      orderBody([{ variantId: v.id, quantity: 1 }], { couponCode: 'CAPONE' }),
    );
    expect(first.status).toBe(201);
    const [row] = await api.db
      .select()
      .from(orders)
      .where(eq(orders.number, first.body.order.number));
    expect(row?.couponCode).toBe('CAPONE');

    // The unpaid order holds the only use: nobody else can take it meanwhile.
    const other = { phone: '9300000001', email: 'other.shopper@example.com' };
    expect((await quoteFor('CAPONE', v.id, other)).coupon).toMatchObject({
      status: 'rejected',
      reason: 'used_up',
    });

    await expireOrders(api.db, new Date(Date.now() + 31 * 60_000));
    expect((await quoteFor('CAPONE', v.id, other)).coupon).toMatchObject({ status: 'applied' });
  });

  it('lets only one of two simultaneous orders take the last use', async () => {
    await api.db
      .insert(coupons)
      .values({ code: 'RACEONE', type: 'flat', value: 50_00, maxUses: 1 });
    const v = await variantOf('cherry-bow-keychain');
    const priced = await quoteFor('RACEONE', v.id, { phone: '9300000002', email: 'r@example.com' });
    expect(priced.coupon).toMatchObject({ status: 'applied' });
    const body = () =>
      orderBody([{ variantId: v.id, quantity: 1 }], {
        couponCode: 'RACEONE',
        expectedTotal: priced.selected.total,
      });
    const results = await Promise.all([place(body()), place(body())]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('limits uses per shopper, matched by email even with a new phone number', async () => {
    await api.db
      .insert(coupons)
      .values({ code: 'ONEEACH', type: 'flat', value: 50_00, maxUsesPerCustomer: 1 });
    const v = await variantOf('cherry-bow-keychain');
    const first = await place(
      orderBody([{ variantId: v.id, quantity: 1 }], {
        couponCode: 'ONEEACH',
        contact: { name: 'meera', phone: '9300000003', email: 'meera@example.com' },
      }),
    );
    expect(first.status).toBe(201);

    const sameEmail = await quoteFor('ONEEACH', v.id, {
      phone: '9300000004',
      email: 'meera@example.com',
    });
    expect(sameEmail.coupon).toMatchObject({ status: 'rejected', reason: 'already_used' });
    const samePhone = await quoteFor('ONEEACH', v.id, {
      phone: '9300000003',
      email: 'meera.new@example.com',
    });
    expect(samePhone.coupon).toMatchObject({ status: 'rejected', reason: 'already_used' });
    const someoneElse = await quoteFor('ONEEACH', v.id, {
      phone: '9300000005',
      email: 'kavya@example.com',
    });
    expect(someoneElse.coupon).toMatchObject({ status: 'applied' });
  });
});
