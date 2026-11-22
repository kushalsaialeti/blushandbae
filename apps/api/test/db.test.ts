import { DEFAULT_CHECKOUT_SETTINGS } from '@bb/shared';
import { count, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../src/db/seed-db';
import {
  addresses,
  categories,
  coupons,
  giftBoxes,
  giftWraps,
  products,
  settings,
  users,
  variants,
} from '../src/db/schema';
import { TEST_OWNER, createTestApi, type TestApi } from './helpers';

let api: TestApi;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(async () => {
  await api.close();
});

describe('seed', () => {
  it('creates the super admin from env, with a bcrypt hash (cost 11)', async () => {
    const [owner] = await api.db.select().from(users).where(eq(users.role, 'super_admin'));
    expect(owner?.email).toBe(TEST_OWNER.email);
    expect(owner?.passwordHash).toMatch(/^\$2[aby]\$11\$/);
    expect(owner?.passwordHash).not.toContain(TEST_OWNER.password);
  });

  it('stores the default checkout settings', async () => {
    const [row] = await api.db.select().from(settings);
    expect(row?.checkout).toEqual(DEFAULT_CHECKOUT_SETTINGS);
  });

  it('seeds 20+ active products with integer-paise INR prices', async () => {
    const [p] = await api.db
      .select({ n: count() })
      .from(products)
      .where(eq(products.status, 'active'));
    expect(p?.n).toBeGreaterThanOrEqual(20);
    const vs = await api.db.select().from(variants);
    for (const v of vs) {
      expect(Number.isSafeInteger(v.price), v.sku).toBe(true);
      expect(v.price).toBeGreaterThanOrEqual(199_00);
      expect(v.price).toBeLessThanOrEqual(2_999_00);
      expect(v.mrp).toBeGreaterThanOrEqual(v.price);
    }
  });

  it('seeds no fake ratings and no stock photos', async () => {
    const rows = await api.db
      .select({ r: products.ratingCount, images: products.images })
      .from(products);
    expect(rows.every((r) => r.r === 0 && r.images.length === 0)).toBe(true);
  });

  it('seeds HELLOBAE, gift boxes and wraps', async () => {
    const [hello] = await api.db.select().from(coupons).where(eq(coupons.code, 'HELLOBAE'));
    expect(hello).toMatchObject({
      type: 'flat',
      value: 100_00,
      firstOrderOnly: true,
      isActive: true,
    });
    const boxes = await api.db.select().from(giftBoxes).orderBy(giftBoxes.sort);
    expect(boxes.map((b) => [b.name, b.capacity, b.price])).toEqual([
      ['mini box', 3, 149_00],
      ['classic box', 6, 199_00],
      ['grand box', 9, 299_00],
    ]);
    const wraps = await api.db.select({ name: giftWraps.name }).from(giftWraps);
    expect(wraps.map((w) => w.name).sort()).toEqual(['blush satin', 'deep rose', 'ivory & gold']);
  });

  it('is idempotent and never replaces the owner', async () => {
    const before = await api.db.select({ n: count() }).from(variants);
    const result = await seedDatabase(api.db, {
      superAdmin: { email: 'someone-else@blushandbae.test', password: 'another-password-1' },
      demoCatalog: true,
    });
    const after = await api.db.select({ n: count() }).from(variants);
    expect(after).toEqual(before);
    expect(result.superAdmin).toBe('exists');
    const owners = await api.db.select().from(users).where(eq(users.role, 'super_admin'));
    expect(owners.map((o) => o.email)).toEqual([TEST_OWNER.email]);
  });
});

describe('database rules', () => {
  it('starts order numbers at 10001', async () => {
    const [row] = await api.db
      .select({ n: sql<number>`nextval('order_number_seq')::int` })
      .from(settings)
      .limit(1);
    expect(row?.n).toBe(10001);
  });

  it('rejects negative stock and MRP below price', async () => {
    const [v] = await api.db.select().from(variants).limit(1);
    if (!v) throw new Error('no variants');
    await expect(
      api.db.update(variants).set({ stock: -1 }).where(eq(variants.id, v.id)),
    ).rejects.toThrow();
    await expect(
      api.db
        .update(variants)
        .set({ mrp: v.price - 1 })
        .where(eq(variants.id, v.id)),
    ).rejects.toThrow();
  });

  it('allows only one super admin', async () => {
    await expect(
      api.db.insert(users).values({
        email: 'second-owner@blushandbae.test',
        name: 'x',
        passwordHash: 'x',
        role: 'super_admin',
      }),
    ).rejects.toThrow();
  });

  it('keeps emails lowercase and coupon codes uppercase', async () => {
    await expect(
      api.db.insert(users).values({ email: 'Mixed@Case.test', name: 'x', passwordHash: 'x' }),
    ).rejects.toThrow();
    await expect(
      api.db.insert(coupons).values({ code: 'lower', type: 'flat', value: 100 }),
    ).rejects.toThrow();
  });

  it('allows at most one default address per customer', async () => {
    const [u] = await api.db
      .insert(users)
      .values({ email: 'addr@blushandbae.test', name: 'Riya', passwordHash: 'x' })
      .returning();
    if (!u) throw new Error('no user');
    const base = {
      userId: u.id,
      name: 'Riya',
      phone: '9876543210',
      line1: 'Flat 4B',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500033',
    };
    await api.db.insert(addresses).values({ ...base, isDefault: true });
    await api.db.insert(addresses).values({ ...base, isDefault: false });
    await expect(api.db.insert(addresses).values({ ...base, isDefault: true })).rejects.toThrow();
  });

  it('deletes a category only when it is empty', async () => {
    const [jewellery] = await api.db
      .select()
      .from(categories)
      .where(eq(categories.slug, 'jewellery'));
    if (!jewellery) throw new Error('no category');
    await expect(
      api.db.delete(categories).where(eq(categories.id, jewellery.id)),
    ).rejects.toThrow();
  });
});
