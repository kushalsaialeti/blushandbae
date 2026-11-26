/**
 * Payments (/api/payments). Confirmation happens on a verified signature (the browser's verify
 * call) or a verified webhook, whichever arrives first; both are idempotent.
 */
import { createHash, randomBytes } from 'node:crypto';
import {
  mockPaySchema,
  orderAccessQuerySchema,
  paymentFailedSchema,
  verifyPaymentSchema,
  type PaymentResultResponse,
} from '@bb/shared';
import { eq } from 'drizzle-orm';
import { Router } from 'express';
import type { Db } from '../db/client';
import { orders, paymentEvents } from '../db/schema';
import { badRequest, HttpError, notFound, parse } from '../lib/http';
import { sendOrderConfirmation } from '../lib/order-mail';
import { verifyOrderToken } from '../lib/order-token';
import { limiter } from '../lib/rate-limit';
import {
  addEvent,
  confirmPayment,
  findOrderByNumber,
  recordPaymentFailure,
} from '../services/orders';
import { mockSecrets, paymentSignature } from '../services/payments';
import type { RouteContext } from './context';

const lateMessage =
  'This order expired before your payment came through. Please contact us with your order number and we’ll sort it out.';

/** Reads `payload.payment.entity` from a Razorpay webhook body. */
function paymentEntity(
  body: unknown,
): { id: string; orderId: string; amount: number; error?: string } | null {
  if (typeof body !== 'object' || body === null || !('payload' in body)) return null;
  const payload = body.payload;
  if (typeof payload !== 'object' || payload === null || !('payment' in payload)) return null;
  const payment = payload.payment;
  if (typeof payment !== 'object' || payment === null || !('entity' in payment)) return null;
  const e = payment.entity;
  if (typeof e !== 'object' || e === null) return null;
  const id = 'id' in e ? e.id : null;
  const orderId = 'order_id' in e ? e.order_id : null;
  const amount = 'amount' in e ? e.amount : null;
  if (typeof id !== 'string' || typeof orderId !== 'string' || typeof amount !== 'number') {
    return null;
  }
  const error =
    'error_description' in e && typeof e.error_description === 'string'
      ? e.error_description.slice(0, 300)
      : undefined;
  return { id, orderId, amount, ...(error ? { error } : {}) };
}

function eventName(body: unknown): string {
  return typeof body === 'object' &&
    body !== null &&
    'event' in body &&
    typeof body.event === 'string'
    ? body.event
    : 'unknown';
}

/** Applies one verified webhook event. Runs inside the payment_events transaction. */
/** Returns the order this event confirmed, if any (to email after the commit). */
async function applyWebhook(tx: Db, body: unknown): Promise<typeof orders.$inferSelect | null> {
  const event = eventName(body);
  const entity = paymentEntity(body);
  if (!entity) return null;
  const [order] = await tx
    .select()
    .from(orders)
    .where(eq(orders.gatewayOrderId, entity.orderId))
    .limit(1);
  if (!order) return null;

  if (event === 'payment.captured' || event === 'order.paid') {
    if (entity.amount !== order.total) {
      // Never confirm an order for a different amount than the server priced.
      await addEvent(tx, order.id, 'amount_mismatch', `webhook amount ${entity.amount}`);
      return null;
    }
    const done = await confirmPayment(tx, { gatewayOrderId: entity.orderId }, entity.id, 'webhook');
    return done.outcome === 'confirmed' ? done.order : null;
  } else if (event === 'payment.failed') {
    await recordPaymentFailure(tx, order.id, entity.error ?? 'payment failed');
  }
  return null;
}

export function paymentsRouter(ctx: RouteContext): Router {
  const r = Router();
  const strict = limiter(ctx.rateLimits.checkout, { store: { db: ctx.db, name: 'payments' } });

  const result = (order: typeof orders.$inferSelect): PaymentResultResponse => ({
    order: { number: order.number, status: order.status, paymentStatus: order.paymentStatus },
  });

  /** The browser hands back Razorpay Checkout's result; the signature decides. */
  r.post('/verify', strict, async (req, res) => {
    const input = parse(verifyPaymentSchema, req.body);
    const order = await findOrderByNumber(ctx.db, input.orderNumber);
    if (order?.gatewayOrderId !== input.gatewayOrderId) {
      throw notFound('We couldn’t find that payment.');
    }
    const valid = ctx.payments.verifyPaymentSignature({
      gatewayOrderId: input.gatewayOrderId,
      gatewayPaymentId: input.gatewayPaymentId,
      signature: input.signature,
    });
    if (!valid) {
      ctx.logger.warn({ order: order.number }, 'payment signature rejected');
      throw new HttpError(
        400,
        'invalid_signature',
        'We couldn’t verify this payment. If money left your account, contact us with your order number.',
      );
    }
    const { outcome, order: after } = await confirmPayment(
      ctx.db,
      { gatewayOrderId: input.gatewayOrderId },
      input.gatewayPaymentId,
      'verify',
    );
    if (outcome === 'paid_after_cancel') throw new HttpError(409, 'order_expired', lateMessage);
    if (outcome === 'confirmed' && after) await sendOrderConfirmation(ctx, after);
    res.json(result(after ?? order));
  });

  /** The payment sheet reported a failed attempt. The order stays payable until it expires. */
  r.post('/failed', strict, async (req, res) => {
    const input = parse(paymentFailedSchema, req.body);
    const { t } = parse(orderAccessQuerySchema, req.query);
    const order = await findOrderByNumber(ctx.db, input.orderNumber);
    if (!order || !(await verifyOrderToken(ctx.env, order.number, t))) {
      throw notFound('We couldn’t find that order.');
    }
    if (order.status === 'pending_payment') {
      await recordPaymentFailure(ctx.db, order.id, input.reason);
    }
    res.json(result(order));
  });

  /**
   * Mock provider only: stands in for Razorpay Checkout, answering with a correctly signed
   * payment (or a decline) so the real verify path runs. Absent with Razorpay.
   */
  r.post('/mock/pay', strict, async (req, res) => {
    if (ctx.payments.name !== 'mock') throw notFound();
    const input = parse(mockPaySchema, req.body);
    const [order] = await ctx.db
      .select({ number: orders.number })
      .from(orders)
      .where(eq(orders.gatewayOrderId, input.gatewayOrderId))
      .limit(1);
    if (!order) throw notFound('We couldn’t find that payment.');
    if (input.outcome === 'failure') {
      res.json({ failed: true, reason: 'Test payment declined.' });
      return;
    }
    const gatewayPaymentId = `mock_pay_${randomBytes(8).toString('hex')}`;
    res.json({
      failed: false,
      gatewayOrderId: input.gatewayOrderId,
      gatewayPaymentId,
      signature: paymentSignature(
        mockSecrets(ctx.env).keySecret,
        input.gatewayOrderId,
        gatewayPaymentId,
      ),
    });
  });

  /**
   * Razorpay webhook (raw body, x-razorpay-signature). Each event is stored once in
   * payment_events in the same transaction that applies it, so a duplicate is ignored and a
   * failure rolls back for Razorpay's retry.
   */
  r.post('/webhook', async (req, res) => {
    const raw: unknown = req.body;
    if (!Buffer.isBuffer(raw)) throw badRequest('Expected a raw JSON body.');
    const signature = req.get('x-razorpay-signature');
    if (!ctx.payments.verifyWebhookSignature(raw, signature)) {
      ctx.logger.warn('webhook signature rejected');
      throw new HttpError(400, 'invalid_signature', 'Invalid webhook signature.');
    }
    let body: unknown;
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch {
      throw badRequest('Invalid JSON body.');
    }
    const eventId =
      req.get('x-razorpay-event-id') ?? `sha256:${createHash('sha256').update(raw).digest('hex')}`;

    const { duplicate, confirmed } = await ctx.db.transaction(async (tx) => {
      const stored = await tx
        .insert(paymentEvents)
        .values({ eventId: eventId.slice(0, 200), type: eventName(body), payload: body })
        .onConflictDoNothing({ target: paymentEvents.eventId })
        .returning({ id: paymentEvents.id });
      if (stored.length === 0) return { duplicate: true, confirmed: null };
      return { duplicate: false, confirmed: await applyWebhook(tx, body) };
    });
    if (confirmed) await sendOrderConfirmation(ctx, confirmed);
    res.json({ ok: true, duplicate });
  });

  return r;
}
