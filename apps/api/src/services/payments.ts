/**
 * Payment providers (section 7): Razorpay in test or live mode, and a mock for local development
 * that follows the same signature rules so the verify path is exercised for real. The mock is
 * refused in production by env validation.
 *
 * Besides signatures, the server asks the gateway itself about every payment before it confirms
 * an order (amount, currency, order and status), captures authorized payments, and looks up an
 * order's payments before the expiry sweep cancels it (a webhook may simply be late).
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Paise } from '@bb/shared';
import type { Env } from '../env';

export interface GatewayOrder {
  id: string;
  amount: Paise;
}

export const GATEWAY_PAYMENT_STATUSES = [
  'created',
  'authorized',
  'captured',
  'refunded',
  'failed',
] as const;
export type GatewayPaymentStatus = (typeof GATEWAY_PAYMENT_STATUSES)[number];

/** A payment as the gateway reports it (Razorpay's payment entity). */
export interface GatewayPayment {
  id: string;
  orderId: string | null;
  amount: Paise;
  currency: string;
  status: GatewayPaymentStatus;
  /** upi, card, netbanking, wallet… */
  method: string | null;
  amountRefunded: Paise;
  errorCode: string | null;
  errorDescription: string | null;
}

export interface PaymentProvider {
  name: 'razorpay' | 'mock';
  /** Public key the browser passes to Razorpay Checkout ("mock" for the mock provider). */
  keyId: string;
  createOrder: (input: { amount: Paise; receipt: string }) => Promise<GatewayOrder>;
  /** Razorpay Checkout's handler signature: HMAC-SHA256(order_id + "|" + payment_id). */
  verifyPaymentSignature: (input: {
    gatewayOrderId: string;
    gatewayPaymentId: string;
    signature: string;
  }) => boolean;
  /** Webhook signature: HMAC-SHA256 of the raw request body with the webhook secret. */
  verifyWebhookSignature: (rawBody: Buffer, signature: string | undefined) => boolean;
  /** The payment as the gateway sees it; null if it doesn't exist. */
  fetchPayment: (paymentId: string) => Promise<GatewayPayment | null>;
  /** Captures an authorized payment for exactly `amount` (already captured: returns it). */
  capturePayment: (paymentId: string, amount: Paise) => Promise<GatewayPayment>;
  /** Every payment attempt made against a gateway order. */
  fetchOrderPayments: (gatewayOrderId: string) => Promise<GatewayPayment[]>;
  /**
   * Mock only: what the test payment sheet does instead of Razorpay Checkout, a captured (or
   * failed) payment for the order's full amount.
   */
  simulatePayment?: (gatewayOrderId: string, outcome: 'success' | 'failure') => GatewayPayment;
}

/** Reads a Razorpay payment entity; null when it doesn't look like one. */
export function parseGatewayPayment(e: unknown): GatewayPayment | null {
  if (typeof e !== 'object' || e === null) return null;
  const r = e as Record<string, unknown>;
  const status = r.status;
  if (
    typeof r.id !== 'string' ||
    typeof r.amount !== 'number' ||
    !Number.isInteger(r.amount) ||
    typeof status !== 'string' ||
    !(GATEWAY_PAYMENT_STATUSES as readonly string[]).includes(status)
  ) {
    return null;
  }
  const str = (v: unknown, max = 300) => (typeof v === 'string' && v ? v.slice(0, max) : null);
  return {
    id: r.id,
    orderId: str(r.order_id, 100),
    amount: r.amount,
    currency: typeof r.currency === 'string' ? r.currency : 'INR',
    status: status as GatewayPaymentStatus,
    method: str(r.method, 40),
    amountRefunded:
      typeof r.amount_refunded === 'number' && Number.isInteger(r.amount_refunded)
        ? r.amount_refunded
        : 0,
    errorCode: str(r.error_code, 100),
    errorDescription: str(r.error_description),
  };
}

export class PaymentGatewayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentGatewayError';
  }
}

export function hmacHex(secret: string, data: string | Buffer): string {
  return createHmac('sha256', secret).update(data).digest('hex');
}

/** Constant-time comparison of two hex digests (false for any malformed input). */
export function safeEqualHex(expected: string, actual: string | undefined): boolean {
  if (!actual || !/^[a-f0-9]+$/i.test(actual) || actual.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(actual.toLowerCase(), 'hex'));
}

export function paymentSignature(secret: string, gatewayOrderId: string, paymentId: string) {
  return hmacHex(secret, `${gatewayOrderId}|${paymentId}`);
}

/**
 * The mock's secrets are derived from ORDER_TOKEN_SECRET so they are never a public constant,
 * yet stable across restarts (e2e signs test webhooks through the test hooks).
 */
export function mockSecrets(env: Pick<Env, 'ORDER_TOKEN_SECRET'>) {
  return {
    keySecret: hmacHex(env.ORDER_TOKEN_SECRET, 'mock-payment-key'),
    webhookSecret: hmacHex(env.ORDER_TOKEN_SECRET, 'mock-payment-webhook'),
  };
}

function signatureChecks(keySecret: string, webhookSecret: string) {
  return {
    verifyPaymentSignature: (input: {
      gatewayOrderId: string;
      gatewayPaymentId: string;
      signature: string;
    }) =>
      safeEqualHex(
        paymentSignature(keySecret, input.gatewayOrderId, input.gatewayPaymentId),
        input.signature,
      ),
    verifyWebhookSignature: (rawBody: Buffer, signature: string | undefined) =>
      safeEqualHex(hmacHex(webhookSecret, rawBody), signature),
  };
}

/** The mock's gateway order ids carry the amount, so they survive an API restart. */
const MOCK_ORDER_ID = /^mock_order_[A-Za-z0-9]+_(\d+)_[a-z0-9]+$/;

export function createMockProvider(env: Pick<Env, 'ORDER_TOKEN_SECRET'>): PaymentProvider {
  const { keySecret, webhookSecret } = mockSecrets(env);
  const payments = new Map<string, GatewayPayment>();
  let n = 0;
  const amountOf = (gatewayOrderId: string): Paise | null => {
    const m = MOCK_ORDER_ID.exec(gatewayOrderId);
    return m?.[1] ? Number(m[1]) : null;
  };
  return {
    name: 'mock',
    keyId: 'mock',
    createOrder: ({ amount, receipt }) => {
      n += 1;
      return Promise.resolve({
        id: `mock_order_${receipt}_${amount}_${Date.now().toString(36)}${n}`,
        amount,
      });
    },
    ...signatureChecks(keySecret, webhookSecret),
    fetchPayment: (paymentId) => Promise.resolve(payments.get(paymentId) ?? null),
    capturePayment: (paymentId, amount) => {
      const p = payments.get(paymentId);
      if (!p) return Promise.reject(new PaymentGatewayError('No such payment.'));
      if (p.status === 'authorized' && p.amount === amount) {
        const captured = { ...p, status: 'captured' as const };
        payments.set(paymentId, captured);
        return Promise.resolve(captured);
      }
      return Promise.resolve(p);
    },
    fetchOrderPayments: (gatewayOrderId) =>
      Promise.resolve([...payments.values()].filter((p) => p.orderId === gatewayOrderId)),
    simulatePayment: (gatewayOrderId, outcome) => {
      const payment: GatewayPayment = {
        id: `mock_pay_${randomBytes(8).toString('hex')}`,
        orderId: gatewayOrderId,
        amount: amountOf(gatewayOrderId) ?? 0,
        currency: 'INR',
        status: outcome === 'success' ? 'captured' : 'failed',
        method: 'upi',
        amountRefunded: 0,
        errorCode: outcome === 'success' ? null : 'BAD_REQUEST_ERROR',
        errorDescription: outcome === 'success' ? null : 'Test payment declined.',
      };
      payments.set(payment.id, payment);
      return payment;
    },
  };
}

const RAZORPAY_API = 'https://api.razorpay.com/v1';
const RAZORPAY_ORDERS_URL = `${RAZORPAY_API}/orders`;

export function createRazorpayProvider(
  config: { keyId: string; keySecret: string; webhookSecret: string },
  fetchImpl: typeof fetch = fetch,
): PaymentProvider {
  const auth = Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64');

  /** One Razorpay API call; null body on 404 when `allow404`. */
  async function call(
    method: 'GET' | 'POST',
    path: string,
    body?: object,
    allow404 = false,
  ): Promise<unknown> {
    let res: Response;
    try {
      res = await fetchImpl(`${RAZORPAY_API}${path}`, {
        method,
        headers: {
          authorization: `Basic ${auth}`,
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new PaymentGatewayError('Razorpay could not be reached.');
    }
    const data: unknown = await res.json().catch(() => null);
    if (allow404 && (res.status === 404 || res.status === 400) && !res.ok) return null;
    if (!res.ok) throw new PaymentGatewayError(`Razorpay answered HTTP ${res.status}.`);
    return data;
  }

  const payment = (data: unknown): GatewayPayment => {
    const p = parseGatewayPayment(data);
    if (!p) throw new PaymentGatewayError('Razorpay sent an unexpected payment.');
    return p;
  };

  return {
    name: 'razorpay',
    keyId: config.keyId,
    async createOrder({ amount, receipt }) {
      let res: Response;
      try {
        res = await fetchImpl(RAZORPAY_ORDERS_URL, {
          method: 'POST',
          headers: { authorization: `Basic ${auth}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            amount,
            currency: 'INR',
            receipt,
            partial_payment: false,
            notes: { order: receipt },
          }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        throw new PaymentGatewayError('Razorpay could not be reached.');
      }
      const body: unknown = await res.json().catch(() => null);
      if (
        !res.ok ||
        typeof body !== 'object' ||
        body === null ||
        !('id' in body) ||
        typeof body.id !== 'string'
      ) {
        throw new PaymentGatewayError(`Razorpay refused the order (HTTP ${res.status}).`);
      }
      return { id: body.id, amount };
    },
    ...signatureChecks(config.keySecret, config.webhookSecret),
    async fetchPayment(paymentId) {
      const data = await call('GET', `/payments/${encodeURIComponent(paymentId)}`, undefined, true);
      return data === null ? null : payment(data);
    },
    async capturePayment(paymentId, amount) {
      const id = encodeURIComponent(paymentId);
      try {
        return payment(await call('POST', `/payments/${id}/capture`, { amount, currency: 'INR' }));
      } catch (err: unknown) {
        // Already captured (auto-capture, or the webhook got there first): report its state.
        const current = await call('GET', `/payments/${id}`, undefined, true);
        if (current !== null) {
          const p = payment(current);
          if (p.status === 'captured') return p;
        }
        throw err;
      }
    },
    async fetchOrderPayments(gatewayOrderId) {
      const data = await call('GET', `/orders/${encodeURIComponent(gatewayOrderId)}/payments`);
      const items =
        typeof data === 'object' && data !== null && 'items' in data && Array.isArray(data.items)
          ? (data.items as unknown[])
          : [];
      return items.map(parseGatewayPayment).filter((p): p is GatewayPayment => p !== null);
    },
  };
}

export function createPaymentProvider(env: Env, fetchImpl: typeof fetch = fetch): PaymentProvider {
  if (env.PAYMENT_PROVIDER === 'razorpay') {
    // env validation guarantees all three are set for razorpay.
    return createRazorpayProvider(
      {
        keyId: env.RAZORPAY_KEY_ID ?? '',
        keySecret: env.RAZORPAY_KEY_SECRET ?? '',
        webhookSecret: env.RAZORPAY_WEBHOOK_SECRET ?? '',
      },
      fetchImpl,
    );
  }
  return createMockProvider(env);
}
