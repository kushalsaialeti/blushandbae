/**
 * The payment flow past the signature: the server asks the gateway about every payment (order,
 * currency, amount, status), captures authorized ones, waits for the webhook when the gateway
 * can't be reached, reconciles before the expiry sweep cancels, records refunds, flags paid but
 * cancelled orders, and writes every step to the payment log. Plus the stock ledger.
 */
import type {
  AdminDashboard,
  AdminOrderDetail,
  CreateOrderResponse,
  PaymentResultResponse,
  ProductDetail,
} from '@bb/shared';
import { and, asc, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  orders,
  paymentEvents,
  paymentTransactions,
  stockMovements,
  variants,
} from '../src/db/schema';
import { expireOrders } from '../src/services/orders';
import { reconcileBeforeExpiry } from '../src/services/payment-flow';
import {
  createMockProvider,
  hmacHex,
  mockSecrets,
  paymentSignature,
  PaymentGatewayError,
  type GatewayPayment,
  type PaymentProvider,
} from '../src/services/payments';
import { createLogger } from '../src/lib/logger';
import {
  client,
  createTestApi,
  errorOf,
  shopper,
  TEST_OWNER,
  testEnv,
  type TestApi,
} from './helpers';

/**
 * The mock gateway, plus knobs: payments the test plants (any status or amount) and an outage
 * switch for the "can Razorpay be reached?" calls.
 */
function controllableGateway() {
  const env = testEnv();
  const base = createMockProvider(env);
  const planted = new Map<string, GatewayPayment>();
  const knobs = { down: false, captures: 0 };
  const provider: PaymentProvider = {
    ...base,
    fetchPayment: (id) => {
      if (knobs.down) return Promise.reject(new PaymentGatewayError('down'));
      return planted.has(id) ? Promise.resolve(planted.get(id) ?? null) : base.fetchPayment(id);
    },
    capturePayment: (id, amount) => {
      if (knobs.down) return Promise.reject(new PaymentGatewayError('down'));
      const p = planted.get(id);
      if (!p) return base.capturePayment(id, amount);
      knobs.captures += 1;
      const captured = { ...p, status: 'captured' as const };
      planted.set(id, captured);
      return Promise.resolve(captured);
    },
    fetchOrderPayments: (gatewayOrderId) => {
      if (knobs.down) return Promise.reject(new PaymentGatewayError('down'));
      return Promise.resolve([...planted.values()].filter((p) => p.orderId === gatewayOrderId));
    },
  };
  const plant = (p: Partial<GatewayPayment> & { id: string; orderId: string; amount: number }) => {
    const payment: GatewayPayment = {
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      amountRefunded: 0,
      errorCode: null,
      errorDescription: null,
      ...p,
    };
    planted.set(p.id, payment);
    return payment;
  };
  return { provider, plant, knobs };
}

const gw = controllableGateway();
let api: TestApi;
beforeAll(async () => {
  api = await createTestApi({ payments: gw.provider });
});
afterAll(async () => {
  await api.close();
});

const logger = createLogger(testEnv({ LOG_LEVEL: 'silent' }));

async function variantOf(slug: string) {
  const res = await request(api.app).get(`/api/catalog/products/${slug}`);
  const v = (res.body as { product: ProductDetail }).product.variants[0];
  if (!v) throw new Error(slug);
  return v;
}

let phoneSeq = 9200000000;
async function placeOnline(slug: string) {
  phoneSeq += 1;
  const phone = String(phoneSeq);
  const c = await shopper(api.app);
  const v = await variantOf(slug);
  const res = await c.post('/api/orders', {
    items: [{ variantId: v.id, quantity: 1 }],
    paymentMethod: 'online',
    contact: { name: 'ananya', phone, email: `ananya.${phone}@example.com` },
    shippingAddress: {
      name: 'ananya',
      phone,
      line1: '12 rose lane',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500033',
    },
  });
  expect(res.status).toBe(201);
  const body = res.body as CreateOrderResponse;
  return {
    c,
    v,
    number: body.order.number,
    total: body.order.total,
    gatewayOrderId: body.payment?.gatewayOrderId ?? '',
  };
}

const sign = (gatewayOrderId: string, paymentId: string) =>
  paymentSignature(mockSecrets(api.env).keySecret, gatewayOrderId, paymentId);

async function orderRow(number: string) {
  const [o] = await api.db.select().from(orders).where(eq(orders.number, number));
  if (!o) throw new Error(number);
  return o;
}

async function logKinds(number: string) {
  const o = await orderRow(number);
  const rows = await api.db
    .select({ kind: paymentTransactions.kind })
    .from(paymentTransactions)
    .where(eq(paymentTransactions.orderId, o.id))
    .orderBy(asc(paymentTransactions.createdAt));
  return rows.map((r) => r.kind);
}

async function webhook(body: object, eventId: string) {
  const raw = JSON.stringify(body);
  return request(api.app)
    .post('/api/payments/webhook')
    .set('content-type', 'application/json')
    .set('x-razorpay-event-id', eventId)
    .set('x-razorpay-signature', hmacHex(mockSecrets(api.env).webhookSecret, raw))
    .send(raw);
}

describe('verify asks the gateway', () => {
  it('refuses a genuinely signed payment for a different amount', async () => {
    const o = await placeOnline('cherry-bow-keychain');
    gw.plant({ id: 'pay_short', orderId: o.gatewayOrderId, amount: 1_00 });
    const res = await o.c.post('/api/payments/verify', {
      orderNumber: o.number,
      gatewayOrderId: o.gatewayOrderId,
      gatewayPaymentId: 'pay_short',
      signature: sign(o.gatewayOrderId, 'pay_short'),
    });
    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('payment_mismatch');
    expect(await orderRow(o.number)).toMatchObject({ status: 'pending_payment' });
    expect(await logKinds(o.number)).toEqual(['gateway_order_created', 'mismatch']);
  });

  it('refuses a payment made against another order', async () => {
    const o = await placeOnline('cherry-bow-keychain');
    gw.plant({ id: 'pay_elsewhere', orderId: 'order_other', amount: o.total });
    const res = await o.c.post('/api/payments/verify', {
      orderNumber: o.number,
      gatewayOrderId: o.gatewayOrderId,
      gatewayPaymentId: 'pay_elsewhere',
      signature: sign(o.gatewayOrderId, 'pay_elsewhere'),
    });
    expect(errorOf(res).code).toBe('payment_mismatch');
  });

  it('captures an authorized payment, then confirms', async () => {
    const o = await placeOnline('velvet-scrunchies-set-of-5');
    gw.plant({ id: 'pay_auth', orderId: o.gatewayOrderId, amount: o.total, status: 'authorized' });
    const before = gw.knobs.captures;
    const res = await o.c.post('/api/payments/verify', {
      orderNumber: o.number,
      gatewayOrderId: o.gatewayOrderId,
      gatewayPaymentId: 'pay_auth',
      signature: sign(o.gatewayOrderId, 'pay_auth'),
    });
    expect(res.status).toBe(200);
    expect((res.body as PaymentResultResponse).order.status).toBe('confirmed');
    expect(gw.knobs.captures).toBe(before + 1);
    expect(await logKinds(o.number)).toEqual(['gateway_order_created', 'authorized', 'captured']);
  });

  it('reports a failed payment and keeps the order payable', async () => {
    const o = await placeOnline('velvet-scrunchies-set-of-5');
    gw.plant({
      id: 'pay_failed',
      orderId: o.gatewayOrderId,
      amount: o.total,
      status: 'failed',
      errorDescription: 'Your bank declined this payment.',
    });
    const res = await o.c.post('/api/payments/verify', {
      orderNumber: o.number,
      gatewayOrderId: o.gatewayOrderId,
      gatewayPaymentId: 'pay_failed',
      signature: sign(o.gatewayOrderId, 'pay_failed'),
    });
    expect(res.status).toBe(402);
    expect(errorOf(res).message).toMatch(/bank declined/);
    expect((await o.c.post(`/api/orders/${o.number}/pay`)).status).toBe(200);
  });

  it('waits for the webhook when the gateway can’t be reached', async () => {
    const o = await placeOnline('velvet-scrunchies-set-of-5');
    gw.plant({ id: 'pay_slow', orderId: o.gatewayOrderId, amount: o.total });
    gw.knobs.down = true;
    try {
      const res = await o.c.post('/api/payments/verify', {
        orderNumber: o.number,
        gatewayOrderId: o.gatewayOrderId,
        gatewayPaymentId: 'pay_slow',
        signature: sign(o.gatewayOrderId, 'pay_slow'),
      });
      expect(res.status).toBe(202);
      expect((res.body as PaymentResultResponse).order.status).toBe('pending_payment');
    } finally {
      gw.knobs.down = false;
    }
    const hook = await webhook(
      {
        event: 'order.paid',
        payload: {
          payment: {
            entity: {
              id: 'pay_slow',
              order_id: o.gatewayOrderId,
              amount: o.total,
              currency: 'INR',
              status: 'captured',
              method: 'card',
            },
          },
        },
      },
      'evt_slow',
    );
    expect(hook.status).toBe(200);
    expect(await orderRow(o.number)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    expect(await logKinds(o.number)).toEqual([
      'gateway_order_created',
      'verify_deferred',
      'captured',
    ]);
  });
});

describe('webhooks', () => {
  it('stores only ids, amounts and statuses of a webhook, never personal or card details', async () => {
    const o = await placeOnline('cherry-bow-keychain');
    gw.plant({ id: 'pay_pii', orderId: o.gatewayOrderId, amount: o.total, status: 'captured' });
    const res = await webhook(
      {
        event: 'payment.captured',
        created_at: 1_765_000_000,
        payload: {
          payment: {
            entity: {
              id: 'pay_pii',
              order_id: o.gatewayOrderId,
              amount: o.total,
              currency: 'INR',
              status: 'captured',
              method: 'card',
              email: 'shopper@example.com',
              contact: '+919876543210',
              vpa: 'shopper@upi',
              card: { last4: '1111', name: 'A Shopper' },
              notes: { address: '1 Rose Lane' },
            },
          },
        },
      },
      'evt_pii',
    );
    expect(res.status).toBe(200);
    const [row] = await api.db
      .select({ payload: paymentEvents.payload })
      .from(paymentEvents)
      .where(eq(paymentEvents.eventId, 'evt_pii'));
    expect(row?.payload).toEqual({
      event: 'payment.captured',
      created_at: 1_765_000_000,
      payment: {
        id: 'pay_pii',
        order_id: o.gatewayOrderId,
        amount: o.total,
        currency: 'INR',
        status: 'captured',
        method: 'card',
      },
    });
    expect(JSON.stringify(row?.payload)).not.toMatch(/example\.com|9876543210|upi|1111|Rose/);
    expect(await orderRow(o.number)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
  });

  it('captures on payment.authorized, records payment.failed, refuses other currencies', async () => {
    const o = await placeOnline('cherry-bow-keychain');
    const entity = (over: object) => ({
      id: 'pay_wh',
      order_id: o.gatewayOrderId,
      amount: o.total,
      currency: 'INR',
      status: 'authorized',
      method: 'upi',
      ...over,
    });
    await webhook(
      {
        event: 'payment.failed',
        payload: {
          payment: { entity: entity({ id: 'pay_wh_f', status: 'failed', error_description: 'x' }) },
        },
      },
      'evt_f',
    );
    await webhook(
      {
        event: 'payment.captured',
        payload: { payment: { entity: entity({ currency: 'USD', status: 'captured' }) } },
      },
      'evt_usd',
    );
    expect((await orderRow(o.number)).status).toBe('pending_payment');

    gw.plant({ id: 'pay_wh', orderId: o.gatewayOrderId, amount: o.total, status: 'authorized' });
    await webhook(
      { event: 'payment.authorized', payload: { payment: { entity: entity({}) } } },
      'evt_a',
    );
    expect(await orderRow(o.number)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    expect(await logKinds(o.number)).toEqual([
      'gateway_order_created',
      'failed',
      'mismatch',
      'authorized',
      'captured',
    ]);
  });

  it('records refunds: partial keeps it paid, the rest marks it refunded', async () => {
    const o = await placeOnline('cherry-bow-keychain');
    const paid = (
      await o.c.post('/api/payments/mock/pay', {
        gatewayOrderId: o.gatewayOrderId,
        outcome: 'success',
      })
    ).body as { gatewayPaymentId: string; signature: string };
    await o.c.post('/api/payments/verify', {
      orderNumber: o.number,
      gatewayOrderId: o.gatewayOrderId,
      ...paid,
    });
    const refund = (id: string, amount: number, refundedTotal: number) => ({
      event: 'refund.processed',
      payload: {
        refund: { entity: { id, payment_id: paid.gatewayPaymentId, amount, status: 'processed' } },
        payment: {
          entity: {
            id: paid.gatewayPaymentId,
            order_id: o.gatewayOrderId,
            amount: o.total,
            currency: 'INR',
            status: 'refunded',
            amount_refunded: refundedTotal,
          },
        },
      },
    });
    await webhook(refund('rfnd_1', 100_00, 100_00), 'evt_r1');
    expect(await orderRow(o.number)).toMatchObject({
      paymentStatus: 'paid',
      amountRefunded: 100_00,
    });
    // A repeat of the same event changes nothing.
    await webhook(refund('rfnd_1', 100_00, 100_00), 'evt_r1');
    await webhook(refund('rfnd_2', o.total - 100_00, o.total), 'evt_r2');
    expect(await orderRow(o.number)).toMatchObject({
      paymentStatus: 'refunded',
      amountRefunded: o.total,
    });
  });
});

describe('the expiry sweep reconciles first', () => {
  const later = () => new Date(Date.now() + 31 * 60_000);
  const deps = () => ({ db: api.db, logger, payments: gw.provider });

  it('confirms an order whose payment came through but whose webhook never arrived', async () => {
    const o = await placeOnline('kitkat-mini-bouquet');
    gw.plant({ id: 'pay_lost_hook', orderId: o.gatewayOrderId, amount: o.total });
    await expireOrders(api.db, later(), (order) => reconcileBeforeExpiry(deps(), order));
    expect(await orderRow(o.number)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    expect(await logKinds(o.number)).toContain('reconciled');
  });

  it('keeps the order a round longer while the gateway is down, then cancels', async () => {
    const o = await placeOnline('kitkat-mini-bouquet');
    gw.knobs.down = true;
    try {
      await expireOrders(api.db, later(), (order) => reconcileBeforeExpiry(deps(), order));
      expect((await orderRow(o.number)).status).toBe('pending_payment');
      // Over an hour past its window: stop waiting.
      const muchLater = new Date(Date.now() + 2 * 60 * 60_000);
      await expireOrders(api.db, muchLater, (order) => reconcileBeforeExpiry(deps(), order));
      expect((await orderRow(o.number)).status).toBe('cancelled');
    } finally {
      gw.knobs.down = false;
    }
  });
});

describe('the admin sees payments and stock', () => {
  it('flags a paid order that had to stay cancelled, with its payment log', async () => {
    const o = await placeOnline('kundan-mini-jhumkis');
    await expireOrders(api.db, new Date(Date.now() + 31 * 60_000));
    await api.db.update(variants).set({ stock: 0 }).where(eq(variants.id, o.v.id));
    gw.plant({ id: 'pay_too_late', orderId: o.gatewayOrderId, amount: o.total });
    const res = await o.c.post('/api/payments/verify', {
      orderNumber: o.number,
      gatewayOrderId: o.gatewayOrderId,
      gatewayPaymentId: 'pay_too_late',
      signature: sign(o.gatewayOrderId, 'pay_too_late'),
    });
    expect(errorOf(res).code).toBe('order_expired');

    const owner = client(api.app);
    await owner.post('/api/admin/auth/login', TEST_OWNER);
    const dash = (await owner.get('/api/admin/dashboard')).body as AdminDashboard;
    expect(dash.payments?.needsRefund).toEqual(
      expect.arrayContaining([expect.objectContaining({ number: o.number, total: o.total })]),
    );
    const id = (await orderRow(o.number)).id;
    const detail = (await owner.get(`/api/admin/orders/${id}`)).body as AdminOrderDetail;
    expect(detail.needsRefund).toBe(true);
    expect(detail.paymentLog.map((l) => l.kind)).toEqual(['gateway_order_created', 'needs_refund']);
    expect(JSON.stringify(detail.paymentLog)).not.toMatch(/@example\.com|ananya/);
    await api.db.update(variants).set({ stock: 20 }).where(eq(variants.id, o.v.id));
  });

  it('keeps a stock ledger: orders, expiries and admin edits, shown on the dashboard', async () => {
    const o = await placeOnline('pearl-hair-clips-set-of-4');
    await expireOrders(api.db, new Date(Date.now() + 31 * 60_000));
    await api.db.update(variants).set({ stock: 33 }).where(eq(variants.id, o.v.id));
    const rows = await api.db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.variantId, o.v.id))
      .orderBy(asc(stockMovements.createdAt));
    const mine = rows.filter((r) => r.orderNumber === o.number || r.reason === 'admin');
    expect(mine.slice(-3).map((r) => [r.reason, r.delta, r.orderNumber])).toEqual([
      ['order', -1, o.number],
      ['order_expired', 1, o.number],
      ['admin', 33 - (rows.at(-2)?.stockAfter ?? 0), null],
    ]);
    expect(rows.at(-1)?.stockAfter).toBe(33);

    const owner = client(api.app);
    await owner.post('/api/admin/auth/login', TEST_OWNER);
    const dash = (await owner.get('/api/admin/dashboard')).body as AdminDashboard;
    expect(dash.inventory?.movements[0]).toMatchObject({ reason: 'admin', stockAfter: 33 });
    expect(dash.inventory).toMatchObject({
      outOfStock: expect.any(Number) as unknown,
      reservedUnpaid: expect.any(Number) as unknown,
    });
    const [held] = await api.db
      .select()
      .from(orders)
      .where(and(eq(orders.number, o.number), eq(orders.status, 'cancelled')));
    expect(held).toBeDefined();
  });
});
