/**
 * Settling an online payment (section 11.3), the one path the verify call, the webhook and the
 * expiry sweep's reconciliation all go through:
 *
 * 1. The payment must belong to the order's gateway order, be in INR and be for exactly the
 *    total the server priced. Anything else is logged as a mismatch and never confirms.
 * 2. failed → recorded (the order stays payable until it expires). created → nothing yet.
 * 3. authorized → captured for the order total (Razorpay refunds uncaptured payments otherwise).
 * 4. captured → the order is confirmed, once (confirmPayment is idempotent). Money for an order
 *    that can no longer be filled is flagged for a refund.
 */
import { and, eq, sql } from 'drizzle-orm';
import type { Logger } from 'pino';
import type { Db } from '../db/client';
import { orders } from '../db/schema';
import { addEvent, confirmPayment, recordPaymentFailure, type ConfirmSource } from './orders';
import { logPayment, type PaymentLogSource } from './payment-log';
import { PaymentGatewayError, type GatewayPayment, type PaymentProvider } from './payments';

type OrderRow = typeof orders.$inferSelect;

export type SettleResult =
  | { kind: 'confirmed' | 'already_paid'; order: OrderRow }
  /** Paid, but the order was cancelled and its stock is gone: flagged for a refund. */
  | { kind: 'paid_after_cancel'; order: OrderRow }
  /** The gateway couldn't be asked or couldn't capture: try again later (the webhook will). */
  | { kind: 'deferred' }
  | { kind: 'not_paid'; reason: string }
  | { kind: 'mismatch'; reason: string };

export interface SettleDeps {
  db: Db;
  logger: Logger;
  payments: PaymentProvider;
}

/** Why a reported payment can't confirm this order, or null when it matches. */
export function paymentMismatch(order: OrderRow, p: GatewayPayment): string | null {
  if (order.paymentMethod !== 'online' || !order.gatewayOrderId) return 'not an online order';
  if (p.orderId !== order.gatewayOrderId) return `payment belongs to order ${p.orderId ?? 'none'}`;
  if (p.currency !== 'INR') return `currency ${p.currency}`;
  if (p.amount !== order.total) return `amount ${p.amount}, order total ${order.total}`;
  return null;
}

export async function settlePayment(
  deps: SettleDeps,
  order: OrderRow,
  reported: GatewayPayment,
  source: ConfirmSource,
): Promise<SettleResult> {
  const { db, logger, payments } = deps;
  const base = {
    orderId: order.id,
    orderNumber: order.number,
    provider: payments.name,
    source: source as PaymentLogSource,
    gatewayOrderId: order.gatewayOrderId,
    gatewayPaymentId: reported.id,
    amount: reported.amount,
    currency: reported.currency,
    method: reported.method,
  };

  const wrong = paymentMismatch(order, reported);
  if (wrong) {
    await logPayment(db, logger, { ...base, kind: 'mismatch', note: wrong });
    await addEvent(db, order.id, 'amount_mismatch', `${source}: ${wrong}`);
    return { kind: 'mismatch', reason: wrong };
  }

  let p = reported;
  if (p.status === 'failed') {
    await logPayment(db, logger, {
      ...base,
      kind: 'failed',
      note: [p.errorCode, p.errorDescription].filter(Boolean).join(': ') || null,
    });
    if (order.status === 'pending_payment') {
      await recordPaymentFailure(db, order.id, p.errorDescription ?? 'payment failed');
    }
    return { kind: 'not_paid', reason: p.errorDescription ?? 'The payment failed.' };
  }
  if (p.status === 'created') return { kind: 'not_paid', reason: 'The payment isn’t complete.' };
  if (p.status === 'refunded') return { kind: 'not_paid', reason: 'This payment was refunded.' };

  if (p.status === 'authorized') {
    await logPayment(db, logger, { ...base, kind: 'authorized' });
    try {
      p = await payments.capturePayment(p.id, order.total);
    } catch (err: unknown) {
      if (!(err instanceof PaymentGatewayError)) throw err;
      await logPayment(db, logger, { ...base, kind: 'capture_failed', note: err.message });
      return { kind: 'deferred' };
    }
    if (p.status !== 'captured') {
      await logPayment(db, logger, { ...base, kind: 'capture_failed', note: `status ${p.status}` });
      return { kind: 'deferred' };
    }
  }

  // Captured: confirm (idempotent: a repeat finds the order already paid).
  const { outcome, order: after } = await confirmPayment(
    db,
    { gatewayOrderId: order.gatewayOrderId ?? '' },
    p.id,
    source,
  );
  if (outcome === 'not_found' || !after) return { kind: 'mismatch', reason: 'order not found' };
  if (outcome === 'confirmed') {
    await logPayment(db, logger, { ...base, kind: 'captured', method: p.method });
    return { kind: 'confirmed', order: after };
  }
  if (outcome === 'paid_after_cancel') {
    await logPayment(db, logger, {
      ...base,
      kind: 'needs_refund',
      note: 'paid after the order was cancelled; stock no longer available',
    });
    return { kind: 'paid_after_cancel', order: after };
  }
  return { kind: 'already_paid', order: after };
}

/**
 * Before the sweep cancels an unpaid order: has a payment actually come through (a late or lost
 * webhook)? Returns 'paid' when it settled the order, 'wait' when the gateway couldn't be asked
 * (keep the order one more round), 'cancel' otherwise.
 */
export async function reconcileBeforeExpiry(
  deps: SettleDeps,
  order: OrderRow,
): Promise<'paid' | 'wait' | 'cancel'> {
  if (!order.gatewayOrderId) return 'cancel';
  let list: GatewayPayment[];
  try {
    list = await deps.payments.fetchOrderPayments(order.gatewayOrderId);
  } catch (err: unknown) {
    if (!(err instanceof PaymentGatewayError)) throw err;
    deps.logger.warn({ order: order.number }, 'could not reconcile before expiry; will retry');
    return 'wait';
  }
  const candidate =
    list.find((p) => p.status === 'captured' && p.amount === order.total) ??
    list.find((p) => p.status === 'authorized' && p.amount === order.total);
  if (!candidate) return 'cancel';
  const result = await settlePayment(deps, order, candidate, 'reconcile');
  if (result.kind === 'confirmed' || result.kind === 'already_paid') {
    await logPayment(deps.db, deps.logger, {
      orderId: order.id,
      orderNumber: order.number,
      provider: deps.payments.name,
      kind: 'reconciled',
      source: 'reconcile',
      gatewayOrderId: order.gatewayOrderId,
      gatewayPaymentId: candidate.id,
      amount: candidate.amount,
    });
    return 'paid';
  }
  return result.kind === 'deferred' ? 'wait' : 'cancel';
}

/**
 * A refund reported by Razorpay (refund.processed). `refundedTotal` is the payment's
 * amount_refunded when the webhook carries it. Returns false when no order matches.
 */
export async function recordRefund(
  deps: SettleDeps,
  input: {
    gatewayPaymentId: string;
    refundId: string;
    amount: number;
    refundedTotal: number | null;
  },
): Promise<boolean> {
  const { db } = deps;
  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.gatewayPaymentId, input.gatewayPaymentId))
    .limit(1);
  if (!order) return false;
  const next = Math.min(order.total, input.refundedTotal ?? order.amountRefunded + input.amount);
  const [after] = await db
    .update(orders)
    .set({
      amountRefunded: sql`greatest(${orders.amountRefunded}, ${next})`,
      ...(next >= order.total ? { paymentStatus: 'refunded' as const } : {}),
    })
    .where(and(eq(orders.id, order.id), eq(orders.paymentMethod, 'online')))
    .returning();
  await addEvent(db, order.id, 'refunded', `${input.amount} paise (${input.refundId})`);
  await logPayment(db, deps.logger, {
    orderId: order.id,
    orderNumber: order.number,
    provider: deps.payments.name,
    kind: 'refunded',
    source: 'webhook',
    gatewayOrderId: order.gatewayOrderId,
    gatewayPaymentId: input.gatewayPaymentId,
    amount: input.amount,
    note: `refund ${input.refundId}; refunded so far ${after?.amountRefunded ?? next}`,
  });
  return true;
}
