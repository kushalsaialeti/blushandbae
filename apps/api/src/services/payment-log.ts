/**
 * The payment log (payment_transactions): every step of every online payment, written in the same
 * transaction as the change it describes where there is one. Ids, amounts, method and the
 * gateway's error text only: never card details, names, phones or emails.
 */
import type { Logger } from 'pino';
import type { Db } from '../db/client';
import { paymentTransactions } from '../db/schema';

export const PAYMENT_LOG_KINDS = [
  /** A Razorpay order was created for the shop order. */
  'gateway_order_created',
  /** Razorpay could not create the order (the shop order was cancelled). */
  'gateway_order_failed',
  /** The browser sent a payment whose signature did not verify. */
  'signature_rejected',
  /** Signature fine, but Razorpay could not be asked about the payment yet (webhook will tell). */
  'verify_deferred',
  /** The payment Razorpay reports doesn't match the order (amount, currency or order id). */
  'mismatch',
  'authorized',
  'captured',
  'capture_failed',
  'failed',
  /** Money arrived for an order that can no longer be filled: refund it in Razorpay. */
  'needs_refund',
  'refunded',
  'refund_failed',
  /** The expiry sweep found a payment the webhook hadn't delivered yet. */
  'reconciled',
] as const;
export type PaymentLogKind = (typeof PAYMENT_LOG_KINDS)[number];

export type PaymentLogSource = 'api' | 'verify' | 'webhook' | 'reconcile' | 'browser';

export interface PaymentLogEntry {
  orderId: string;
  orderNumber: string;
  provider: 'razorpay' | 'mock';
  kind: PaymentLogKind;
  source: PaymentLogSource;
  gatewayOrderId?: string | null | undefined;
  gatewayPaymentId?: string | null | undefined;
  amount?: number | null | undefined;
  currency?: string | null | undefined;
  method?: string | null | undefined;
  note?: string | null | undefined;
}

const WARN: ReadonlySet<PaymentLogKind> = new Set([
  'signature_rejected',
  'mismatch',
  'capture_failed',
  'needs_refund',
  'refund_failed',
  'gateway_order_failed',
]);

/** Writes one log row and the matching structured log line. */
export async function logPayment(db: Db, logger: Logger, e: PaymentLogEntry): Promise<void> {
  await db.insert(paymentTransactions).values({
    orderId: e.orderId,
    provider: e.provider,
    kind: e.kind,
    source: e.source,
    gatewayOrderId: e.gatewayOrderId ?? null,
    gatewayPaymentId: e.gatewayPaymentId ?? null,
    amount: e.amount ?? null,
    currency: e.currency ?? null,
    method: e.method ?? null,
    note: e.note?.slice(0, 300) ?? null,
  });
  const line = {
    payment: e.kind,
    source: e.source,
    order: e.orderNumber,
    gatewayOrderId: e.gatewayOrderId ?? undefined,
    gatewayPaymentId: e.gatewayPaymentId ?? undefined,
    amount: e.amount ?? undefined,
  };
  if (WARN.has(e.kind)) logger.warn(line, `payment ${e.kind}`);
  else logger.info(line, `payment ${e.kind}`);
}
