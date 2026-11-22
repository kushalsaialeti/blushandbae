import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { signOrderToken, verifyOrderToken } from '../src/lib/order-token';
import {
  createRazorpayProvider,
  PaymentGatewayError,
  safeEqualHex,
} from '../src/services/payments';
import { createPincodeLookup, parseIndiaPost } from '../src/services/pincode';
import { testEnv } from './helpers';

const config = { keyId: 'rzp_test_abc', keySecret: 'key-secret', webhookSecret: 'hook-secret' };

describe('Razorpay provider', () => {
  it('checks the checkout signature as HMAC-SHA256(order_id|payment_id, key secret)', () => {
    const p = createRazorpayProvider(config);
    const signature = createHmac('sha256', 'key-secret').update('order_1|pay_1').digest('hex');
    expect(
      p.verifyPaymentSignature({ gatewayOrderId: 'order_1', gatewayPaymentId: 'pay_1', signature }),
    ).toBe(true);
    expect(
      p.verifyPaymentSignature({ gatewayOrderId: 'order_1', gatewayPaymentId: 'pay_2', signature }),
    ).toBe(false);
    expect(
      p.verifyPaymentSignature({
        gatewayOrderId: 'order_1',
        gatewayPaymentId: 'pay_1',
        signature: signature.toUpperCase(),
      }),
    ).toBe(true);
  });

  it('checks the webhook signature over the raw body with the webhook secret', () => {
    const p = createRazorpayProvider(config);
    const raw = Buffer.from('{"event":"payment.captured"}');
    const sig = createHmac('sha256', 'hook-secret').update(raw).digest('hex');
    expect(p.verifyWebhookSignature(raw, sig)).toBe(true);
    expect(p.verifyWebhookSignature(Buffer.from('{"event":"payment.captured" }'), sig)).toBe(false);
    expect(p.verifyWebhookSignature(raw, undefined)).toBe(false);
    const withKeySecret = createHmac('sha256', 'key-secret').update(raw).digest('hex');
    expect(p.verifyWebhookSignature(raw, withKeySecret)).toBe(false);
  });

  it('creates orders in paise with basic auth and reports gateway errors', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const ok = createRazorpayProvider(config, (url, init) => {
      calls.push({ url: url instanceof Request ? url.url : url.toString(), init: init ?? {} });
      return Promise.resolve(Response.json({ id: 'order_rzp_1', amount: 72_700 }));
    });
    await expect(ok.createOrder({ amount: 72_700, receipt: 'BB10001' })).resolves.toEqual({
      id: 'order_rzp_1',
      amount: 72_700,
    });
    expect(calls[0]?.url).toBe('https://api.razorpay.com/v1/orders');
    const headers = new Headers(calls[0]?.init.headers);
    expect(headers.get('authorization')).toBe(
      `Basic ${Buffer.from('rzp_test_abc:key-secret').toString('base64')}`,
    );
    const sent = calls[0]?.init.body;
    expect(JSON.parse(typeof sent === 'string' ? sent : '{}')).toMatchObject({
      amount: 72_700,
      currency: 'INR',
      receipt: 'BB10001',
    });

    const refused = createRazorpayProvider(config, () =>
      Promise.resolve(Response.json({ error: { code: 'BAD_REQUEST_ERROR' } }, { status: 400 })),
    );
    await expect(refused.createOrder({ amount: 1, receipt: 'x' })).rejects.toBeInstanceOf(
      PaymentGatewayError,
    );
    const offline = createRazorpayProvider(config, () => Promise.reject(new TypeError('fetch')));
    await expect(offline.createOrder({ amount: 1, receipt: 'x' })).rejects.toBeInstanceOf(
      PaymentGatewayError,
    );
  });

  it('compares digests safely', () => {
    expect(safeEqualHex('ab'.repeat(32), 'ab'.repeat(32))).toBe(true);
    expect(safeEqualHex('ab'.repeat(32), 'ab'.repeat(31))).toBe(false);
    expect(safeEqualHex('ab'.repeat(32), 'zz'.repeat(32))).toBe(false);
    expect(safeEqualHex('ab'.repeat(32), undefined)).toBe(false);
  });
});

describe('order access token', () => {
  it('opens only the order it was issued for, and only with the order secret', async () => {
    const env = testEnv();
    const token = await signOrderToken(env, 'BB10001');
    expect(await verifyOrderToken(env, 'BB10001', token)).toBe(true);
    expect(await verifyOrderToken(env, 'BB10002', token)).toBe(false);
    const other = testEnv({ ORDER_TOKEN_SECRET: 'another-order-secret-0000000000000000' });
    expect(await verifyOrderToken(other, 'BB10001', token)).toBe(false);
    expect(await verifyOrderToken(env, 'BB10001', undefined)).toBe(false);
    expect(await verifyOrderToken(env, 'BB10001', 'not.a.jwt')).toBe(false);
  });
});

describe('pincode lookup', () => {
  const answer = [
    {
      Status: 'Success',
      PostOffice: [{ Name: 'Connaught Place', District: 'Central Delhi', State: 'Delhi' }],
    },
  ];

  it('reads district and state from India Post, and nothing else', () => {
    expect(parseIndiaPost('110001', answer)).toEqual({
      pincode: '110001',
      city: 'Central Delhi',
      state: 'Delhi',
    });
    expect(parseIndiaPost('999999', [{ Status: 'Error', PostOffice: null }])).toBeNull();
    expect(parseIndiaPost('110001', { nope: true })).toBeNull();
  });

  it('caches answers, and turns into a no-op without a URL or on network errors', async () => {
    let calls = 0;
    const lookup = createPincodeLookup('https://example.test/pincode/', () => {
      calls += 1;
      return Promise.resolve(Response.json(answer));
    });
    expect(await lookup('110001')).toMatchObject({ city: 'Central Delhi' });
    await lookup('110001');
    expect(calls).toBe(1);
    expect(await createPincodeLookup('')('110001')).toBeNull();
    const offline = createPincodeLookup('https://example.test/', () =>
      Promise.reject(new TypeError('offline')),
    );
    expect(await offline('110001')).toBeNull();
  });
});

describe('environment', () => {
  it('refuses the e2e test hooks in production', () => {
    expect(() =>
      testEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgres://u:p@localhost/db',
        PAYMENT_PROVIDER: 'razorpay',
        RAZORPAY_KEY_ID: 'a',
        RAZORPAY_KEY_SECRET: 'b',
        RAZORPAY_WEBHOOK_SECRET: 'c',
        E2E_TEST_HOOKS: 'true',
      }),
    ).toThrow(/Test hooks are not allowed in production/);
    expect(testEnv().E2E_TEST_HOOKS).toBe(false);
  });
});
