import { describe, expect, it } from 'vitest';
import { DEFAULT_CHECKOUT_SETTINGS } from './pricing';
import {
  catalogQuerySchema,
  checkoutSettingsSchema,
  couponCodeSchema,
  couponFormSchema,
  createOrderSchema,
  emailSchema,
  newsletterSchema,
  phoneSchema,
  pincodePatternSchema,
  pincodeSchema,
  productFormSchema,
  quoteRequestSchema,
  teamMemberCreateSchema,
  teamMemberUpdateSchema,
} from './schemas';

const uuid = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';

describe('primitives', () => {
  it('normalises Indian mobile numbers', () => {
    for (const input of [
      '9876543210',
      '+91 98765 43210',
      '+919876543210',
      '098765-43210',
      '91 9876543210',
    ]) {
      expect(phoneSchema.parse(input)).toBe('9876543210');
    }
    for (const bad of ['5876543210', '98765', '+1 2025550123', '98765432101']) {
      expect(phoneSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('validates pincodes and COD pincode patterns', () => {
    expect(pincodeSchema.parse(' 500033 ')).toBe('500033');
    expect(pincodeSchema.safeParse('050033').success).toBe(false);
    expect(pincodeSchema.safeParse('50003').success).toBe(false);
    expect(pincodePatternSchema.parse('110*')).toBe('110*');
    expect(pincodePatternSchema.parse('110001')).toBe('110001');
    expect(pincodePatternSchema.safeParse('110001*').success).toBe(false);
    expect(pincodePatternSchema.safeParse('*').success).toBe(false);
  });

  it('lowercases emails and uppercases coupon codes', () => {
    expect(emailSchema.parse('  Riya@Example.COM ')).toBe('riya@example.com');
    expect(emailSchema.safeParse('not-an-email').success).toBe(false);
    expect(couponCodeSchema.parse(' hellobae ')).toBe('HELLOBAE');
    expect(couponCodeSchema.safeParse('no spaces').success).toBe(false);
  });
});

describe('checkout settings', () => {
  it('rejects turning off both payment methods', () => {
    const r = checkoutSettingsSchema.safeParse({
      ...DEFAULT_CHECKOUT_SETTINGS,
      onlinePaymentsEnabled: false,
      codEnabled: false,
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('At least one payment method must stay on.');
  });

  it('rejects a COD minimum above the maximum, and float money', () => {
    const tooHigh = { ...DEFAULT_CHECKOUT_SETTINGS, codMinOrder: 5_000_00 };
    expect(checkoutSettingsSchema.safeParse(tooHigh).success).toBe(false);
    const float = { ...DEFAULT_CHECKOUT_SETTINGS, codFee: 39.5 };
    expect(checkoutSettingsSchema.safeParse(float).success).toBe(false);
  });

  it('rejects duplicate saving tiers', () => {
    const giftBoxSavingTiers = [
      { minItems: 4, percent: 8 },
      { minItems: 4, percent: 10 },
    ];
    const r = checkoutSettingsSchema.safeParse({
      ...DEFAULT_CHECKOUT_SETTINGS,
      giftBoxSavingTiers,
    });
    expect(r.success).toBe(false);
  });
});

describe('bag and checkout bodies', () => {
  it('keeps only variant ids and quantities, never prices', () => {
    const parsed = quoteRequestSchema.parse({
      items: [{ variantId: uuid, quantity: 2, price: 1 }],
      couponCode: 'hellobae',
    });
    expect(parsed.items[0]).toEqual({ variantId: uuid, quantity: 2 });
    expect(parsed.couponCode).toBe('HELLOBAE');
    expect(parsed.paymentMethod).toBe('online');
  });

  it('rejects an empty bag and impossible quantities', () => {
    expect(quoteRequestSchema.safeParse({}).success).toBe(false);
    expect(
      quoteRequestSchema.safeParse({ items: [{ variantId: uuid, quantity: 0 }] }).success,
    ).toBe(false);
    expect(
      quoteRequestSchema.safeParse({ items: [{ variantId: uuid, quantity: 1.5 }] }).success,
    ).toBe(false);
  });

  it('validates a full order body', () => {
    const r = createOrderSchema.safeParse({
      items: [
        { variantId: uuid, quantity: 1, personalisation: { text: 'ananya', font: 'script' } },
      ],
      paymentMethod: 'cod',
      contact: { name: 'Riya Sharma', phone: '+91 98765 43210', email: 'riya@example.com' },
      shippingAddress: {
        name: 'Riya Sharma',
        phone: '9876543210',
        line1: 'Flat 4B, Rose Residency, Jubilee Hills',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500033',
      },
    });
    expect(r.success).toBe(true);
  });

  it('limits gift notes to 160 characters', () => {
    const r = quoteRequestSchema.safeParse({
      giftBoxes: [
        { boxId: uuid, wrapId: uuid, itemVariantIds: [uuid], noteMessage: 'x'.repeat(161) },
      ],
    });
    expect(r.success).toBe(false);
  });

  it('requires consent for the newsletter', () => {
    expect(newsletterSchema.safeParse({ phone: '9876543210', consent: false }).success).toBe(false);
    expect(newsletterSchema.parse({ phone: '9876543210', consent: true }).source).toBe('home');
  });
});

describe('catalogue query', () => {
  it('coerces URL params and rejects min > max', () => {
    const q = catalogQuerySchema.parse({ page: '2', min: '0', max: '49900', inStock: 'true' });
    expect(q).toMatchObject({
      page: 2,
      limit: 24,
      min: 0,
      max: 49900,
      inStock: true,
      sort: 'featured',
    });
    expect(catalogQuerySchema.safeParse({ min: '500', max: '100' }).success).toBe(false);
    expect(catalogQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
  });
});

describe('admin forms', () => {
  it('caps percent coupons and orders dates', () => {
    expect(couponFormSchema.safeParse({ code: 'BAE', type: 'percent', value: 95 }).success).toBe(
      false,
    );
    const backwards = {
      code: 'BAE',
      type: 'flat',
      value: 100_00,
      startsAt: '2026-12-10',
      endsAt: '2026-12-01',
    };
    expect(couponFormSchema.safeParse(backwards).success).toBe(false);
  });

  it('requires at least one real permission for a new admin', () => {
    const base = { name: 'Asha', email: 'asha@example.com', password: 'long-enough-12' };
    expect(teamMemberCreateSchema.safeParse({ ...base, permissions: [] }).success).toBe(false);
    expect(teamMemberCreateSchema.safeParse({ ...base, permissions: ['orders'] }).success).toBe(
      true,
    );
    expect(teamMemberCreateSchema.safeParse({ ...base, permissions: ['team'] }).success).toBe(
      false,
    );
  });

  it('refuses publish or archive without the products permission', () => {
    const base = { name: 'Asha', email: 'asha@example.com', password: 'long-enough-12' };
    const lone = teamMemberCreateSchema.safeParse({ ...base, permissions: ['products.publish'] });
    expect(lone.success).toBe(false);
    expect(lone.error?.issues[0]?.message).toContain('also needs');
    expect(
      teamMemberCreateSchema.safeParse({ ...base, permissions: ['products', 'products.publish'] })
        .success,
    ).toBe(true);
  });

  it('needs at least 12 characters for an admin password (shoppers need 8)', () => {
    const base = { name: 'Asha', email: 'asha@example.com', permissions: ['orders'] };
    expect(teamMemberCreateSchema.safeParse({ ...base, password: 'elevenchars' }).success).toBe(
      false,
    );
    expect(teamMemberCreateSchema.safeParse({ ...base, password: 'twelve-chars' }).success).toBe(
      true,
    );
    expect(teamMemberUpdateSchema.safeParse({ password: 'short-pass' }).success).toBe(false);
  });

  it('rejects an empty admin update', () => {
    expect(teamMemberUpdateSchema.safeParse({}).success).toBe(false);
    expect(teamMemberUpdateSchema.safeParse({ status: 'disabled' }).success).toBe(true);
  });

  it('rejects MRP below price, duplicate SKUs, and box-eligible products without a gift category', () => {
    const variant = {
      name: 'blush pink',
      sku: 'TMB-600-BLS',
      price: 799_00,
      mrp: 999_00,
      stock: 5,
    };
    const product = {
      name: 'Name Tumbler',
      slug: 'name-tumbler',
      categoryId: uuid,
      variants: [variant],
    };
    expect(productFormSchema.safeParse(product).success).toBe(true);
    const cheapMrp = { ...product, variants: [{ ...variant, mrp: 500_00 }] };
    expect(productFormSchema.safeParse(cheapMrp).success).toBe(false);
    expect(productFormSchema.safeParse({ ...product, variants: [variant, variant] }).success).toBe(
      false,
    );
    expect(productFormSchema.safeParse({ ...product, isBoxEligible: true }).success).toBe(false);
  });
});
