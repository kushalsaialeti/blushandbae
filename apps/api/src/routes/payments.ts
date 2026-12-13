/**
 * Payments (/api/payments). An order is confirmed only by a payment the server has checked twice:
 * a valid Razorpay signature (HMAC-SHA256, constant-time) and the gateway's own record of the
 * payment (right order, INR, exactly the priced total, captured; authorized ones are captured
 * here). The browser's verify call and the webhook both go through services/payment-flow.ts and
 * are idempotent; whichever arrives first confirms. Every step is written to the payment log.
 */
import { createHash } from 'node:crypto';
import {
  mockPaySchema,
  paymentFailedSchema,
  verifyPaymentSchema,
  type PaymentResultResponse,
} from '@bb/shared';
import { eq } from 'drizzle-orm';
import { Router, type Request } from 'express';
import type { Db } from '../db/client';
import { orders, paymentEvents } from '../db/schema';
import { currentCustomer, requireCustomer } from '../lib/auth';
import { badRequest, HttpError, notFound, parse } from '../lib/http';
import { sendOrderConfirmation } from '../lib/order-mail';
import { limiter } from '../lib/rate-limit';
import { findOrderByNumber, recordPaymentFailure } from '../services/orders';
import { recordRefund, settlePayment, type SettleDeps } from '../services/payment-flow';
import { logPayment } from '../services/payment-log';
import {
  mockSecrets,
  parseGatewayPayment,
  paymentSignature,
  PaymentGatewayError,
} from '../services/payments';
import type { RouteContext } from './context';

type OrderRow = typeof orders.$inferSelect;

const lateMessage =
  'This order expired before your payment came through. We’ve flagged it for a refund; please contact us with your order number if you have questions.';

// ---------- webhook payload readers (the body is already signature-checked) ----------

function at(body: unknown, ...path: string[]): unknown {
  let v: unknown = body;
  for (const key of path) {
    if (typeof v !== 'object' || v === null || !(key in v)) return undefined;
    v = (v as Record<string, unknown>)[key];
  }
  return v;
}

function eventName(body: unknown): string {
  const e = at(body, 'event');
  return typeof e === 'string' ? e.slice(0, 100) : 'unknown';
}

/** Keeps only these fields of each entity: no email, phone, UPI id, card, bank or notes. */
const KEEP: Readonly<Record<'payment' | 'refund' | 'order', readonly string[]>> = {
  payment: [
    'id',
    'order_id',
    'amount',
    'currency',
    'status',
    'method',
    'captured',
    'amount_refunded',
    'refund_status',
    'error_code',
    'error_reason',
    'created_at',
  ],
  refund: ['id', 'payment_id', 'amount', 'currency', 'status', 'created_at'],
  order: ['id', 'amount', 'amount_paid', 'currency', 'status', 'attempts', 'created_at'],
};

/**
 * What payment_events stores of a webhook: the event, its time and the ids, amounts and statuses
 * of the payment, refund and order. Shoppers' personal and card details are never kept.
 */
export function webhookRecord(body: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = { event: eventName(body) };
  const created = at(body, 'created_at');
  if (typeof created === 'number') out.created_at = created;
  for (const [entity, fields] of Object.entries(KEEP)) {
    const e = at(body, 'payload', entity, 'entity');
    if (typeof e !== 'object' || e === null) continue;
    const kept: Record<string, unknown> = {};
    for (const f of fields) {
      const v = (e as Record<string, unknown>)[f];
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') kept[f] = v;
    }
    out[entity] = kept;
  }
  return out;
}

export function paymentsRouter(ctx: RouteContext): Router {
  const r = Router();
  const strict = limiter(ctx.rateLimits.checkout, { store: { db: ctx.db, name: 'payments' } });
  const signedIn = requireCustomer(ctx.env, ctx.db);
  const deps = (db: Db): SettleDeps => ({ db, logger: ctx.logger, payments: ctx.payments });

  const result = (order: OrderRow): PaymentResultResponse => ({
    order: { number: order.number, status: order.status, paymentStatus: order.paymentStatus },
  });

  /** The signed-in shopper's own order (same 404 for "no such order" and "not yours"). */
  async function ownOrder(req: Request, number: string): Promise<OrderRow> {
    const me = currentCustomer(req);
    const order = await findOrderByNumber(ctx.db, number);
    if (!me || order?.userId !== me.id) throw notFound('We couldn’t find that order.');
    return order;
  }

  /** The browser hands back Razorpay Checkout's result; the signature and the gateway decide. */
  r.post('/verify', strict, signedIn, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const input = parse(verifyPaymentSchema, req.body);
    const order = await ownOrder(req, input.orderNumber);
    if (order.gatewayOrderId !== input.gatewayOrderId) {
      throw notFound('We couldn’t find that payment.');
    }
    const log = {
      orderId: order.id,
      orderNumber: order.number,
      provider: ctx.payments.name,
      source: 'verify' as const,
      gatewayOrderId: input.gatewayOrderId,
      gatewayPaymentId: input.gatewayPaymentId,
    };
    const valid = ctx.payments.verifyPaymentSignature({
      gatewayOrderId: input.gatewayOrderId,
      gatewayPaymentId: input.gatewayPaymentId,
      signature: input.signature,
    });
    if (!valid) {
      await logPayment(ctx.db, ctx.logger, { ...log, kind: 'signature_rejected' });
      throw new HttpError(
        400,
        'invalid_signature',
        'We couldn’t verify this payment. If money left your account, contact us with your order number.',
      );
    }
    if (order.paymentStatus === 'paid') {
      res.json(result(order));
      return;
    }

    let payment;
    try {
      payment = await ctx.payments.fetchPayment(input.gatewayPaymentId);
    } catch (err: unknown) {
      if (!(err instanceof PaymentGatewayError)) throw err;
      // Signature is genuine but Razorpay can't be asked right now: the webhook (or the expiry
      // sweep's reconciliation) confirms it. The success page waits for that.
      await logPayment(ctx.db, ctx.logger, { ...log, kind: 'verify_deferred', note: err.message });
      res.status(202).json(result(order));
      return;
    }
    if (!payment) {
      await logPayment(ctx.db, ctx.logger, { ...log, kind: 'mismatch', note: 'payment not found' });
      throw new HttpError(
        400,
        'payment_not_found',
        'We couldn’t find this payment with our payment partner. Please try again.',
      );
    }

    const settled = await settlePayment(deps(ctx.db), order, payment, 'verify');
    switch (settled.kind) {
      case 'confirmed':
        await sendOrderConfirmation(ctx, settled.order);
        res.json(result(settled.order));
        return;
      case 'already_paid':
        res.json(result(settled.order));
        return;
      case 'paid_after_cancel':
        throw new HttpError(409, 'order_expired', lateMessage);
      case 'deferred':
        res.status(202).json(result(order));
        return;
      case 'not_paid':
        throw new HttpError(402, 'payment_failed', `${settled.reason} You can try again.`);
      case 'mismatch':
        throw new HttpError(
          400,
          'payment_mismatch',
          'This payment doesn’t match your order. If money left your account, contact us with your order number.',
        );
    }
  });

  /** The payment sheet reported a failed attempt. The order stays payable until it expires. */
  r.post('/failed', strict, signedIn, async (req, res) => {
    const input = parse(paymentFailedSchema, req.body);
    const order = await ownOrder(req, input.orderNumber);
    if (order.status === 'pending_payment') {
      await recordPaymentFailure(ctx.db, order.id, input.reason);
      await logPayment(ctx.db, ctx.logger, {
        orderId: order.id,
        orderNumber: order.number,
        provider: ctx.payments.name,
        kind: 'failed',
        source: 'browser',
        gatewayOrderId: order.gatewayOrderId,
        note: input.reason ?? null,
      });
    }
    res.json(result(order));
  });

  /**
   * Mock provider only: stands in for Razorpay Checkout, answering with a correctly signed
   * payment (or a decline) so the real verify path runs. Absent with Razorpay.
   */
  r.post('/mock/pay', strict, signedIn, async (req, res) => {
    if (ctx.payments.name !== 'mock' || !ctx.payments.simulatePayment) throw notFound();
    const input = parse(mockPaySchema, req.body);
    const [order] = await ctx.db
      .select({ number: orders.number, userId: orders.userId })
      .from(orders)
      .where(eq(orders.gatewayOrderId, input.gatewayOrderId))
      .limit(1);
    if (order?.userId !== currentCustomer(req)?.id) {
      throw notFound('We couldn’t find that payment.');
    }
    const payment = ctx.payments.simulatePayment(input.gatewayOrderId, input.outcome);
    if (input.outcome === 'failure') {
      res.json({ failed: true, reason: payment.errorDescription ?? 'Test payment declined.' });
      return;
    }
    res.json({
      failed: false,
      gatewayOrderId: input.gatewayOrderId,
      gatewayPaymentId: payment.id,
      signature: paymentSignature(mockSecrets(ctx.env).keySecret, input.gatewayOrderId, payment.id),
    });
  });

  /** Applies one verified webhook event inside its payment_events transaction. */
  async function applyWebhook(tx: Db, body: unknown): Promise<OrderRow | null> {
    const event = eventName(body);

    if (event.startsWith('refund.')) {
      const refund = at(body, 'payload', 'refund', 'entity');
      const paymentId = at(refund, 'payment_id');
      const refundId = at(refund, 'id');
      const amount = at(refund, 'amount');
      if (typeof paymentId !== 'string' || typeof refundId !== 'string') return null;
      if (typeof amount !== 'number' || !Number.isInteger(amount)) return null;
      if (event === 'refund.processed') {
        const p = parseGatewayPayment(at(body, 'payload', 'payment', 'entity'));
        await recordRefund(deps(tx), {
          gatewayPaymentId: paymentId,
          refundId,
          amount,
          refundedTotal: p?.amountRefunded ?? null,
        });
      } else if (event === 'refund.failed') {
        const [o] = await tx
          .select()
          .from(orders)
          .where(eq(orders.gatewayPaymentId, paymentId))
          .limit(1);
        if (o) {
          await logPayment(tx, ctx.logger, {
            orderId: o.id,
            orderNumber: o.number,
            provider: ctx.payments.name,
            kind: 'refund_failed',
            source: 'webhook',
            gatewayOrderId: o.gatewayOrderId,
            gatewayPaymentId: paymentId,
            amount,
            note: `refund ${refundId}`,
          });
        }
      }
      return null;
    }

    if (
      !['payment.authorized', 'payment.captured', 'payment.failed', 'order.paid'].includes(event)
    ) {
      return null; // stored and acknowledged; nothing to do
    }
    const payment = parseGatewayPayment(at(body, 'payload', 'payment', 'entity'));
    if (!payment?.orderId) return null;
    const [order] = await tx
      .select()
      .from(orders)
      .where(eq(orders.gatewayOrderId, payment.orderId))
      .limit(1);
    if (!order) return null;
    // order.paid carries the captured payment; payment.* events carry their own status.
    const settled = await settlePayment(deps(tx), order, payment, 'webhook');
    return settled.kind === 'confirmed' ? settled.order : null;
  }

  /**
   * Razorpay webhook (raw body, x-razorpay-signature). Each event is stored once in
   * payment_events in the same transaction that applies it, so a duplicate is ignored and a
   * failure rolls back for Razorpay's retry (it retries on any non-2xx answer).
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
        .values({
          eventId: eventId.slice(0, 200),
          type: eventName(body),
          payload: webhookRecord(body),
        })
        .onConflictDoNothing({ target: paymentEvents.eventId })
        .returning({ id: paymentEvents.id });
      if (stored.length === 0) return { duplicate: true, confirmed: null };
      return { duplicate: false, confirmed: await applyWebhook(tx, body) };
    });
    if (duplicate) ctx.logger.info({ event: eventName(body) }, 'duplicate webhook ignored');
    if (confirmed) await sendOrderConfirmation(ctx, confirmed);
    res.json({ ok: true, duplicate });
  });

  return r;
}
