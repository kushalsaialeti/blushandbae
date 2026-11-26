import { describe, expect, it } from 'vitest';
import type { CheckoutSettings } from './schemas';
import { checkoutSettingsSchema } from './schemas';
import {
  COD_REASONS,
  DEFAULT_CHECKOUT_SETTINGS,
  NEW_CUSTOMER,
  applyCoupon,
  computeQuote,
  evaluateCod,
  freeShippingRemaining,
  giftBoxPrice,
  pincodeAllowed,
  pincodeMatches,
  savingTierFor,
  shippingFor,
  type CodContext,
  type CodReason,
  type CouponRecord,
  type QuoteInput,
} from './pricing';

const S = DEFAULT_CHECKOUT_SETTINGS;
const NOW = new Date('2026-11-22T10:00:00+05:30');

function settings(overrides: Partial<CheckoutSettings> = {}): CheckoutSettings {
  return { ...S, ...overrides };
}

function coupon(overrides: Partial<CouponRecord> = {}): CouponRecord {
  return {
    code: 'HELLOBAE',
    type: 'flat',
    value: 100_00,
    maxDiscount: null,
    minOrder: 0,
    maxUses: null,
    usedCount: 0,
    maxUsesPerCustomer: null,
    usesByShopper: 0,
    firstOrderOnly: false,
    startsAt: null,
    endsAt: null,
    isActive: true,
    ...overrides,
  };
}

function quote(overrides: Partial<QuoteInput> = {}): ReturnType<typeof computeQuote> {
  return computeQuote({
    settings: S,
    lines: [],
    giftBoxes: [],
    coupon: null,
    giftWrap: false,
    pincode: '500033',
    paymentMethod: 'online',
    customer: NEW_CUSTOMER,
    isFirstOrder: true,
    now: NOW,
    ...overrides,
  });
}

describe('default settings', () => {
  it('match section 11.1 and pass their own schema', () => {
    expect(checkoutSettingsSchema.parse(S)).toEqual(S);
    expect(S.codMinOrder).toBe(29900);
    expect(S.codMaxOrder).toBe(300000);
    expect(S.codFee).toBe(3900);
    expect(S.prepaidDiscount).toBe(5000);
    expect(S.shippingFee).toBe(7900);
    expect(S.freeShippingThreshold).toBe(79900);
    expect(S.giftWrapFee).toBe(4900);
    expect(S.paymentWindowMinutes).toBe(30);
  });
});

describe('evaluateCod: every reason, in order', () => {
  const ok: CodContext = { orderValue: 1_000_00, pincode: '500033', customer: NEW_CUSTOMER };

  const cases: {
    reason: CodReason;
    settings?: Partial<CheckoutSettings>;
    ctx?: Partial<CodContext>;
  }[] = [
    { reason: 'disabled', settings: { codEnabled: false } },
    { reason: 'customer_blocked', ctx: { customer: { ...NEW_CUSTOMER, codBlocked: true } } },
    { reason: 'rto_history', ctx: { customer: { ...NEW_CUSTOMER, hasRtoHistory: true } } },
    { reason: 'first_order', settings: { codFirstOrderAllowed: false } },
    { reason: 'below_minimum', ctx: { orderValue: 298_99 } },
    { reason: 'above_maximum', ctx: { orderValue: 3_000_01 } },
    { reason: 'pincode_missing', ctx: { pincode: '' } },
    { reason: 'pincode_not_allowed', settings: { codPincodeMode: 'block', codPincodes: ['500*'] } },
  ];

  it('has a test case for every reason', () => {
    expect(cases.map((c) => c.reason)).toEqual([...COD_REASONS]);
  });

  for (const c of cases) {
    it(`returns ${c.reason} with a friendly message`, () => {
      const d = evaluateCod(settings(c.settings), { ...ok, ...c.ctx });
      expect(d.eligible).toBe(false);
      if (d.eligible) return;
      expect(d.reason).toBe(c.reason);
      expect(d.message.length).toBeGreaterThan(10);
    });
  }

  it('is eligible with the fee when every rule passes', () => {
    const d = evaluateCod(S, ok);
    expect(d).toEqual({
      eligible: true,
      fee: 39_00,
      message: 'Cash on delivery available (₹39 fee).',
    });
  });

  it('returns the FIRST failing reason when several fail', () => {
    const everythingWrong: CodContext = {
      orderValue: 1,
      pincode: undefined,
      customer: { codBlocked: true, hasRtoHistory: true, hasDeliveredOrder: false },
    };
    const strict = settings({
      codFirstOrderAllowed: false,
      codPincodeMode: 'allow',
      codPincodes: [],
    });
    const order: [Partial<CheckoutSettings>, Partial<CodContext>, CodReason][] = [
      [{ codEnabled: false }, {}, 'disabled'],
      [{}, {}, 'customer_blocked'],
      [{}, { customer: { ...everythingWrong.customer, codBlocked: false } }, 'rto_history'],
      [
        {},
        { customer: { codBlocked: false, hasRtoHistory: false, hasDeliveredOrder: false } },
        'first_order',
      ],
      [
        {},
        { customer: { codBlocked: false, hasRtoHistory: false, hasDeliveredOrder: true } },
        'below_minimum',
      ],
    ];
    for (const [s, ctx, reason] of order) {
      const d = evaluateCod({ ...strict, ...s }, { ...everythingWrong, ...ctx });
      expect(d.eligible ? 'ok' : d.reason).toBe(reason);
    }
  });

  it('accepts the exact min and max boundaries', () => {
    expect(evaluateCod(S, { ...ok, orderValue: 299_00 }).eligible).toBe(true);
    expect(evaluateCod(S, { ...ok, orderValue: 3_000_00 }).eligible).toBe(true);
  });

  it('ignores RTO history when codBlockAfterRto is off', () => {
    const d = evaluateCod(settings({ codBlockAfterRto: false }), {
      ...ok,
      customer: { ...NEW_CUSTOMER, hasRtoHistory: true },
    });
    expect(d.eligible).toBe(true);
  });

  it('lets a returning customer use COD when first orders must prepay', () => {
    const d = evaluateCod(settings({ codFirstOrderAllowed: false }), {
      ...ok,
      customer: { ...NEW_CUSTOMER, hasDeliveredOrder: true },
    });
    expect(d.eligible).toBe(true);
  });

  it('mentions the prepaid saving only when online payments are on', () => {
    const on = evaluateCod(settings({ codEnabled: false }), ok);
    const off = evaluateCod(settings({ codEnabled: false, onlinePaymentsEnabled: false }), ok);
    expect(on.message).toContain('save ₹50');
    expect(off.message).not.toContain('save');
  });
});

describe('pincode rules', () => {
  it('matches exact pincodes and * prefixes', () => {
    expect(pincodeMatches('110001', '110001')).toBe(true);
    expect(pincodeMatches('110002', '110001')).toBe(false);
    expect(pincodeMatches('110045', '110*')).toBe(true);
    expect(pincodeMatches('120045', '110*')).toBe(false);
  });

  it('applies all / allow / block modes', () => {
    expect(pincodeAllowed('790001', 'all', ['79*'])).toBe(true);
    expect(pincodeAllowed('500033', 'allow', ['500*'])).toBe(true);
    expect(pincodeAllowed('411045', 'allow', ['500*'])).toBe(false);
    expect(pincodeAllowed('790001', 'block', ['79*'])).toBe(false);
    expect(pincodeAllowed('500033', 'block', ['79*'])).toBe(true);
  });
});

describe('applyCoupon', () => {
  const ctx = { subtotal: 1_000_00, isFirstOrder: true, now: NOW };

  it('applies a flat coupon', () => {
    const r = applyCoupon('hellobae', coupon(), ctx);
    expect(r).toMatchObject({ status: 'applied', code: 'HELLOBAE', discount: 100_00 });
  });

  it('applies a percent coupon, rounding down to the paisa', () => {
    const r = applyCoupon('TEN', coupon({ code: 'TEN', type: 'percent', value: 10 }), {
      ...ctx,
      subtotal: 999_99,
    });
    expect(r).toMatchObject({ status: 'applied', discount: 99_99 });
  });

  it('caps a percent coupon at maxDiscount', () => {
    const r = applyCoupon('BIG', coupon({ type: 'percent', value: 50, maxDiscount: 150_00 }), ctx);
    expect(r).toMatchObject({ status: 'applied', discount: 150_00 });
  });

  it('never discounts more than the subtotal', () => {
    const r = applyCoupon('HELLOBAE', coupon({ value: 500_00 }), { ...ctx, subtotal: 199_00 });
    expect(r).toMatchObject({ status: 'applied', discount: 199_00 });
  });

  const rejections: [string, CouponRecord | null, Partial<typeof ctx>, string][] = [
    ['unknown code', null, {}, 'not_found'],
    ['inactive', coupon({ isActive: false }), {}, 'inactive'],
    ['not started', coupon({ startsAt: new Date('2026-12-01') }), {}, 'not_started'],
    ['expired', coupon({ endsAt: new Date('2026-11-01') }), {}, 'expired'],
    ['expires exactly now', coupon({ endsAt: NOW }), {}, 'expired'],
    ['used up', coupon({ maxUses: 100, usedCount: 100 }), {}, 'used_up'],
    [
      'per-customer limit reached',
      coupon({ maxUsesPerCustomer: 1, usesByShopper: 1 }),
      {},
      'already_used',
    ],
    ['below minimum order', coupon({ minOrder: 1_500_00 }), {}, 'below_minimum'],
    [
      'first order only',
      coupon({ firstOrderOnly: true }),
      { isFirstOrder: false },
      'first_order_only',
    ],
  ];
  for (const [name, record, c, reason] of rejections) {
    it(`rejects: ${name}`, () => {
      const r = applyCoupon('HELLOBAE', record, { ...ctx, ...c });
      expect(r.status).toBe('rejected');
      if (r.status === 'rejected') {
        expect(r.reason).toBe(reason);
        expect(r.message).toMatch(/HELLOBAE/);
      }
    });
  }

  it('checks rules in order: inactive beats expired beats used up', () => {
    const r = applyCoupon(
      'X',
      coupon({ isActive: false, endsAt: new Date('2020-01-01'), maxUses: 1, usedCount: 1 }),
      ctx,
    );
    expect(r.status === 'rejected' && r.reason).toBe('inactive');
  });

  it('tells the shopper how much more to add for the minimum', () => {
    const r = applyCoupon('HELLOBAE', coupon({ minOrder: 1_500_00 }), ctx);
    expect(r.message).toContain('₹500 more');
  });

  it('allows the coupon exactly at the minimum and exactly at the start time', () => {
    expect(applyCoupon('H', coupon({ minOrder: 1_000_00 }), ctx).status).toBe('applied');
    expect(applyCoupon('H', coupon({ startsAt: NOW }), ctx).status).toBe('applied');
  });
});

describe('shipping threshold', () => {
  it('charges shipping just below the threshold and is free at or above it', () => {
    expect(shippingFor(798_99, S)).toBe(79_00);
    expect(shippingFor(799_00, S)).toBe(0);
    expect(shippingFor(1_200_00, S)).toBe(0);
  });

  it('reports how much is left for free shipping', () => {
    expect(freeShippingRemaining(649_00, S)).toBe(150_00);
    expect(freeShippingRemaining(900_00, S)).toBe(0);
  });

  it('uses the subtotal AFTER the coupon', () => {
    const q = quote({
      lines: [{ variantId: 'v1', unitPrice: 849_00, quantity: 1 }],
      coupon: { code: 'HELLOBAE', record: coupon() },
    });
    expect(q.subtotal).toBe(849_00);
    expect(q.couponDiscount).toBe(100_00);
    expect(q.shippingFee).toBe(79_00);
    expect(q.freeShippingRemaining).toBe(50_00);
  });

  it('does not count gift wrap or the prepaid discount toward the threshold', () => {
    const q = quote({
      lines: [{ variantId: 'v1', unitPrice: 760_00, quantity: 1 }],
      giftWrap: true,
    });
    expect(q.shippingFee).toBe(79_00);
  });
});

describe('gift box pricing', () => {
  const tiers = S.giftBoxSavingTiers;

  it('picks the highest tier reached', () => {
    expect(savingTierFor(3, tiers)).toBeNull();
    expect(savingTierFor(4, tiers)?.percent).toBe(8);
    expect(savingTierFor(5, tiers)?.percent).toBe(8);
    expect(savingTierFor(6, tiers)?.percent).toBe(12);
    expect(savingTierFor(9, [...tiers].reverse())?.percent).toBe(12);
  });

  it('prices a classic box with 6 items at a 12% saving on items only', () => {
    const b = giftBoxPrice(
      {
        boxPrice: 199_00,
        wrapPrice: 0,
        itemPrices: [649_00, 799_00, 299_00, 399_00, 349_00, 449_00],
      },
      tiers,
    );
    expect(b.itemsTotal).toBe(2_944_00);
    expect(b.saving).toBe(353_28);
    expect(b.total).toBe(199_00 + 2_944_00 - 353_28);
    expect(b.nextTier).toBeNull();
  });

  it('has no saving under 4 items and nudges toward the next tier', () => {
    const b = giftBoxPrice({ boxPrice: 199_00, wrapPrice: 0, itemPrices: [649_00, 799_00] }, tiers);
    expect(b.saving).toBe(0);
    expect(b.total).toBe(1_647_00);
    expect(b.nextTier).toEqual({ itemsNeeded: 2, percent: 8 });
  });

  it('adds the wrap price and nudges from 8% to 12%', () => {
    const b = giftBoxPrice(
      { boxPrice: 149_00, wrapPrice: 20_00, itemPrices: [100_00, 100_00, 100_00, 100_00] },
      tiers,
    );
    expect(b.saving).toBe(32_00);
    expect(b.total).toBe(149_00 + 20_00 + 400_00 - 32_00);
    expect(b.nextTier).toEqual({ itemsNeeded: 2, percent: 12 });
  });
});

describe('computeQuote', () => {
  const bag = [
    { variantId: 'tumbler', unitPrice: 799_00, quantity: 1 },
    { variantId: 'charm', unitPrice: 349_00, quantity: 1 },
    { variantId: 'huggies', unitPrice: 649_00, quantity: 1 },
  ];

  it('matches the checkout artboard: ₹1,797 + wrap, prepaid vs COD', () => {
    const q = quote({ lines: bag, giftWrap: true });
    expect(q.subtotal).toBe(1_797_00);
    expect(q.shippingFee).toBe(0);
    expect(q.giftWrapFee).toBe(49_00);
    expect(q.baseTotal).toBe(1_846_00);
    expect(q.online.total).toBe(1_796_00);
    expect(q.cod.total).toBe(1_885_00);
    expect(q.cod.decision.eligible).toBe(true);
    expect(q.cod.total - q.online.total).toBe(89_00);
  });

  it('applies the operations in order: coupon → shipping → wrap → payment adjustment', () => {
    const q = quote({
      lines: [{ variantId: 'v', unitPrice: 450_00, quantity: 2 }],
      coupon: { code: 'HELLOBAE', record: coupon() },
      giftWrap: true,
      paymentMethod: 'cod',
    });
    expect(q.subtotal).toBe(900_00);
    expect(q.couponDiscount).toBe(100_00);
    expect(q.shippingFee).toBe(0);
    expect(q.baseTotal).toBe(800_00 + 49_00);
    expect(q.selected).toEqual({ method: 'cod', available: true, total: 849_00 + 39_00 });
  });

  it('includes built boxes in the subtotal', () => {
    const q = quote({
      lines: [{ variantId: 'v', unitPrice: 100_00, quantity: 1 }],
      giftBoxes: [{ boxPrice: 149_00, wrapPrice: 0, itemPrices: [299_00, 399_00, 449_00] }],
    });
    expect(q.boxesSubtotal).toBe(149_00 + 1_147_00);
    expect(q.subtotal).toBe(100_00 + 1_296_00);
  });

  it('reports a rejected coupon without discounting', () => {
    const q = quote({ lines: bag, coupon: { code: 'NOPE', record: null } });
    expect(q.couponDiscount).toBe(0);
    expect(q.coupon?.status).toBe('rejected');
  });

  it('marks COD unavailable with its reason, and the COD total still includes the fee', () => {
    const q = quote({ lines: bag, pincode: null, paymentMethod: 'cod' });
    expect(q.cod.decision).toMatchObject({ eligible: false, reason: 'pincode_missing' });
    expect(q.selected.available).toBe(false);
  });

  it('checks the COD limits against the amount to collect, fee included', () => {
    // 2,962 + 0 shipping = 2,962; + ₹39 fee = 3,001 > ₹3,000 max.
    const q = quote({ lines: [{ variantId: 'v', unitPrice: 2_962_00, quantity: 1 }] });
    expect(q.cod.total).toBe(3_001_00);
    expect(q.cod.decision).toMatchObject({ eligible: false, reason: 'above_maximum' });
  });

  it('marks online unavailable when the admin turns it off', () => {
    const q = quote({ lines: bag, settings: settings({ onlinePaymentsEnabled: false }) });
    expect(q.online.available).toBe(false);
    expect(q.selected.available).toBe(false);
  });

  it('never lets the prepaid discount push the total below zero', () => {
    const q = quote({
      lines: [{ variantId: 'v', unitPrice: 100_00, quantity: 1 }],
      coupon: { code: 'ALL', record: coupon({ value: 100_00 }) },
      settings: settings({ shippingFee: 0 }),
    });
    expect(q.baseTotal).toBe(0);
    expect(q.online.total).toBe(0);
  });

  it('only produces integer paise', () => {
    const q = quote({
      lines: [{ variantId: 'v', unitPrice: 333_33, quantity: 3 }],
      coupon: { code: 'P', record: coupon({ type: 'percent', value: 7 }) },
      giftBoxes: [{ boxPrice: 199_00, wrapPrice: 0, itemPrices: [123_45, 234_56, 345_67, 456_78] }],
    });
    for (const v of [q.subtotal, q.couponDiscount, q.baseTotal, q.online.total, q.cod.total]) {
      expect(Number.isSafeInteger(v)).toBe(true);
    }
  });

  it('rejects non-integer quantities or prices', () => {
    expect(() => quote({ lines: [{ variantId: 'v', unitPrice: 10.5, quantity: 1 }] })).toThrow(
      RangeError,
    );
    expect(() => quote({ lines: [{ variantId: 'v', unitPrice: 100, quantity: 0 }] })).toThrow(
      RangeError,
    );
  });
});
