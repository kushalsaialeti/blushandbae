/**
 * Payment providers (section 7): Razorpay in test or live mode, and a mock for local development
 * that follows the same signature rules so the verify path is exercised for real. The mock is
 * refused in production by env validation.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Paise } from '@bb/shared';
import type { Env } from '../env';

export interface GatewayOrder {
  id: string;
  amount: Paise;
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

export function createMockProvider(env: Pick<Env, 'ORDER_TOKEN_SECRET'>): PaymentProvider {
  const { keySecret, webhookSecret } = mockSecrets(env);
  let n = 0;
  return {
    name: 'mock',
    keyId: 'mock',
    createOrder: ({ amount, receipt }) => {
      n += 1;
      return Promise.resolve({
        id: `mock_order_${receipt}_${Date.now().toString(36)}${n}`,
        amount,
      });
    },
    ...signatureChecks(keySecret, webhookSecret),
  };
}

const RAZORPAY_ORDERS_URL = 'https://api.razorpay.com/v1/orders';

export function createRazorpayProvider(
  config: { keyId: string; keySecret: string; webhookSecret: string },
  fetchImpl: typeof fetch = fetch,
): PaymentProvider {
  const auth = Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64');
  return {
    name: 'razorpay',
    keyId: config.keyId,
    async createOrder({ amount, receipt }) {
      let res: Response;
      try {
        res = await fetchImpl(RAZORPAY_ORDERS_URL, {
          method: 'POST',
          headers: { authorization: `Basic ${auth}`, 'content-type': 'application/json' },
          body: JSON.stringify({ amount, currency: 'INR', receipt, notes: { order: receipt } }),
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
