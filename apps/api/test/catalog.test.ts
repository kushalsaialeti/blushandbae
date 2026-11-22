import type {
  BagVariant,
  CategorySummary,
  CollectionDetail,
  DeliveryCheckResponse,
  HomeData,
  Paged,
  ProductDetail,
  ProductListResponse,
  ProductSummary,
  SearchSuggestionsResponse,
  StorefrontSettings,
} from '@bb/shared';
import { DEFAULT_CHECKOUT_SETTINGS } from '@bb/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { categories, newsletterSignups, products, settings } from '../src/db/schema';
import { createLogger } from '../src/lib/logger';
import { createSettingsService } from '../src/services/settings';
import { RELAXED_LIMITS, createTestApi, type TestApi } from './helpers';

let api: TestApi;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(async () => {
  await api.close();
});

async function get<T>(
  url: string,
): Promise<{ status: number; body: T; headers: Record<string, string> }> {
  const res = await request(api.app).get(url);
  return {
    status: res.status,
    body: res.body as T,
    headers: res.headers,
  };
}

const list = (query = '') => get<Paged<ProductSummary>>(`/api/catalog/products${query}`);

describe('categories, collections, home', () => {
  it('lists visible categories in order with active product counts', async () => {
    const { status, body, headers } = await get<{ categories: CategorySummary[] }>(
      '/api/catalog/categories',
    );
    expect(status).toBe(200);
    expect(headers['cache-control']).toMatch(/public, max-age=60/);
    expect(body.categories.map((c) => c.slug)).toEqual([
      'jewellery',
      'handbags',
      'watches',
      'tumblers',
      'bag-charms',
      'hair',
      'beauty',
      'hampers',
    ]);
    expect(body.categories.find((c) => c.slug === 'jewellery')?.productCount).toBe(9);
  });

  it('returns collections and a collection with its curated products in order', async () => {
    const { body } = await get<{ collection: CollectionDetail }>(
      '/api/catalog/collections/coquette-edit',
    );
    expect(body.collection.title).toBe('coquette');
    expect(body.collection.products[0]?.slug).toBe('bow-pearl-drop-earrings');
    expect(body.collection.productCount).toBe(body.collection.products.length);
    expect((await get('/api/catalog/collections/nope')).status).toBe(404);
  });

  it('builds the home rails', async () => {
    const { body } = await get<HomeData>('/api/catalog/home');
    expect(body.categories.length).toBe(8);
    expect(body.newArrivals.length).toBeGreaterThan(0);
    expect(body.newArrivals.every((p) => p.isNew)).toBe(true);
    expect(body.under499.length).toBeGreaterThan(0);
    expect(body.under499.every((p) => p.price <= 499_00)).toBe(true);
    expect(body.bestsellers.length).toBeGreaterThan(0);
    expect(body.hampers.every((p) => p.categorySlug === 'hampers')).toBe(true);
    expect(body.collections.map((c) => c.slug)).toContain('under-499');
  });
});

describe('product listing', () => {
  it('pages through every active product', async () => {
    const first = await list('?limit=12');
    expect(first.status).toBe(200);
    expect(first.body.total).toBeGreaterThanOrEqual(20);
    expect(first.body.items).toHaveLength(12);
    const second = await list('?limit=12&page=2');
    const ids = new Set(first.body.items.map((p) => p.id));
    expect(second.body.items.some((p) => ids.has(p.id))).toBe(false);
  });

  it('caps the page size at 50', async () => {
    expect((await list('?limit=51')).status).toBe(400);
  });

  it('filters by category, price band, tag and stock', async () => {
    const jewellery = await list('?category=jewellery&limit=50');
    expect(jewellery.body.total).toBe(9);
    expect(jewellery.body.items.every((p) => p.categorySlug === 'jewellery')).toBe(true);

    const under = await list('?max=49900&limit=50');
    expect(under.body.items.every((p) => p.price <= 49900)).toBe(true);
    const band = await list('?min=50000&max=100000&limit=50');
    expect(band.body.items.every((p) => p.price >= 50000 && p.price <= 100000)).toBe(true);

    const pearl = await list('?tag=pearl&limit=50');
    expect(pearl.body.items.length).toBeGreaterThan(0);
    expect(pearl.body.items.every((p) => p.tags.includes('pearl'))).toBe(true);

    const inStock = await list('?inStock=true&limit=50');
    expect(inStock.body.items.every((p) => p.stockLeft > 0)).toBe(true);
  });

  it('filters by collection', async () => {
    const { body } = await list('?collection=desi-glam');
    expect(body.items.map((p) => p.slug).sort()).toEqual(
      ['desi-glam-edit-box', 'kundan-mini-jhumkis', 'zari-potli-bag'].sort(),
    );
  });

  it('sorts by price both ways and by newest', async () => {
    const asc = (await list('?sort=price_asc&limit=50')).body.items.map((p) => p.price);
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
    const desc = (await list('?sort=price_desc&limit=50')).body.items.map((p) => p.price);
    expect(desc).toEqual([...desc].sort((a, b) => b - a));
    const newest = (await list('?sort=newest&limit=1')).body.items[0];
    expect(newest?.slug).toBe('pearl-drop-huggie-hoops');
  });

  it('searches names and tags', async () => {
    const { body } = await list('?q=tumbler');
    expect(body.items.map((p) => p.slug)).toEqual(
      expect.arrayContaining(['personalised-name-tumbler-600ml', 'glass-can-tumbler-bamboo-lid']),
    );
    const partial = await list('?q=jhum');
    expect(partial.body.items.map((p) => p.slug)).toContain('kundan-mini-jhumkis');
    const wild = await list(`?q=${encodeURIComponent('%')}`);
    expect(wild.body.total).toBe(0);
  });

  it('builds card data from variants: lowest price, its MRP, stock, swatches, quick add', async () => {
    const { body } = await list('?limit=50');
    const huggies = body.items.find((p) => p.slug === 'pearl-drop-huggie-hoops');
    expect(huggies).toMatchObject({ price: 649_00, mrp: 899_00, stockLeft: 15, badge: 'new' });
    expect(huggies?.swatches.map((s) => s.name)).toEqual(['gold', 'silver']);
    expect(huggies?.quickAddVariantId).toEqual(expect.any(String));
    const tumbler = body.items.find((p) => p.slug === 'personalised-name-tumbler-600ml');
    expect(tumbler?.badge).toBe('customise');
    expect(tumbler?.quickAddVariantId).toBeNull();
    expect(tumbler?.rating).toBeNull();
  });

  it('hides drafts and products in hidden categories', async () => {
    await api.db.update(products).set({ status: 'draft' }).where(eq(products.slug, 'teddy-20cm'));
    await api.db.update(categories).set({ isVisible: false }).where(eq(categories.slug, 'beauty'));
    try {
      const { body } = await list('?limit=50');
      expect(body.items.map((p) => p.slug)).not.toContain('teddy-20cm');
      expect(body.items.some((p) => p.categorySlug === 'beauty')).toBe(false);
      expect((await get('/api/catalog/products/teddy-20cm')).status).toBe(404);
    } finally {
      await api.db
        .update(products)
        .set({ status: 'active' })
        .where(eq(products.slug, 'teddy-20cm'));
      await api.db.update(categories).set({ isVisible: true }).where(eq(categories.slug, 'beauty'));
    }
  });
});

describe('product detail', () => {
  it('returns variants, personalisation, related items and the set', async () => {
    const { status, body } = await get<{ product: ProductDetail }>(
      '/api/catalog/products/personalised-name-tumbler-600ml',
    );
    expect(status).toBe(200);
    const p = body.product;
    expect(p.variants.map((v) => v.name)).toEqual(['blush pink', 'sky blue', 'cream', 'lilac']);
    expect(p.personalisation).toEqual({
      label: 'add her name',
      maxLength: 12,
      fonts: ['script', 'clean', 'cute'],
    });
    expect(p.category).toEqual({ slug: 'tumblers', name: 'tumblers' });
    expect(p.related.every((r) => r.categorySlug === 'tumblers' && r.id !== p.id)).toBe(true);
    expect(p.completeTheSet.length).toBeGreaterThan(0);
    expect(p.completeTheSet.every((r) => r.categorySlug !== 'tumblers')).toBe(true);
  });

  it('returns JSON 404 for an unknown slug and 400 for a malformed one', async () => {
    const missing = await get<{ error: { code: string } }>('/api/catalog/products/no-such-thing');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('not_found');
    expect((await get('/api/catalog/products/Bad_Slug!')).status).toBe(400);
  });
});

describe('search suggestions', () => {
  it('suggests products and categories after 2 characters', async () => {
    const { body } = await get<SearchSuggestionsResponse>('/api/catalog/search/suggest?q=tu');
    expect(body.categories).toEqual([{ slug: 'tumblers', name: 'tumblers' }]);
    expect(body.products.length).toBeGreaterThan(0);
    expect(body.products.length).toBeLessThanOrEqual(5);
    expect(body.products[0]).toEqual({
      slug: expect.any(String),
      name: expect.any(String),
      price: expect.any(Number),
      image: null,
    });
    expect((await get('/api/catalog/search/suggest?q=t')).status).toBe(400);
  });
});

describe('delivery check', () => {
  it('returns an ETA window and the COD decision with its fee', async () => {
    const { status, body } = await get<DeliveryCheckResponse>(
      '/api/catalog/delivery-check?pincode=500033&value=79900',
    );
    expect(status).toBe(200);
    expect(body.etaDays).toEqual({ min: 3, max: 5 });
    expect(body.etaDates.from <= body.etaDates.to).toBe(true);
    expect(body.cod).toEqual({
      available: true,
      fee: 39_00,
      message: 'Cash on delivery available (₹39 fee).',
    });
  });

  it('explains when COD is not available (over the limit)', async () => {
    const { body } = await get<DeliveryCheckResponse>(
      '/api/catalog/delivery-check?pincode=500033&value=299000',
    );
    expect(body.cod).toMatchObject({ available: false, reason: 'above_maximum' });
  });

  it('follows the admin settings: blocked pincodes, COD switched off', async () => {
    // A new app (fresh 10-second settings cache) over the same database.
    const fresh = () =>
      createApp({
        env: api.env,
        logger: createLogger(api.env),
        db: api.db,
        rateLimits: RELAXED_LIMITS,
        settings: createSettingsService(api.db),
      });
    const check = async (pincode: string) =>
      (await request(fresh()).get(`/api/catalog/delivery-check?pincode=${pincode}&value=99900`))
        .body as DeliveryCheckResponse;
    try {
      await api.db
        .update(settings)
        .set({
          checkout: { ...DEFAULT_CHECKOUT_SETTINGS, codPincodeMode: 'block', codPincodes: ['79*'] },
        })
        .where(eq(settings.id, 1));
      expect((await check('790001')).cod).toMatchObject({
        available: false,
        reason: 'pincode_not_allowed',
      });
      expect((await check('500033')).cod.available).toBe(true);

      await api.db
        .update(settings)
        .set({ checkout: { ...DEFAULT_CHECKOUT_SETTINGS, codEnabled: false } })
        .where(eq(settings.id, 1));
      expect((await check('500033')).cod).toMatchObject({ available: false, reason: 'disabled' });
    } finally {
      await api.db
        .update(settings)
        .set({ checkout: DEFAULT_CHECKOUT_SETTINGS })
        .where(eq(settings.id, 1));
    }
  });

  it('validates the pincode', async () => {
    expect((await get('/api/catalog/delivery-check?pincode=12345')).status).toBe(400);
  });
});

describe('bag hydration', () => {
  it('returns variant + product info for stored variant IDs', async () => {
    const { body } = await list('?limit=50');
    const id = body.items.find((p) => p.slug === 'bunny-plush-bag-charm')?.quickAddVariantId ?? '';
    const res = await get<{ variants: BagVariant[] }>(`/api/catalog/variants?ids=${id},${id}`);
    expect(res.status).toBe(200);
    expect(res.body.variants).toHaveLength(1);
    expect(res.body.variants[0]).toMatchObject({
      variantId: id,
      productSlug: 'bunny-plush-bag-charm',
      price: 349_00,
      isActive: true,
    });
    expect(res.headers['cache-control']).toBe('no-store');
    expect((await get('/api/catalog/variants?ids=not-a-uuid')).status).toBe(400);
  });
});

describe('wishlist product cards', () => {
  it('returns visible products in the order asked for, skipping unknown and hidden ones', async () => {
    const { body } = await list('?limit=50');
    const byslug = (slug: string) => body.items.find((p) => p.slug === slug)?.id ?? '';
    const bunny = byslug('bunny-plush-bag-charm');
    const teddy = byslug('teddy-20cm');
    const unknown = '00000000-0000-4000-8000-000000000000';
    const url = `/api/catalog/product-cards?ids=${teddy},${unknown},${bunny},${teddy}`;
    const res = await get<{ products: ProductSummary[] }>(url);
    expect(res.status).toBe(200);
    expect(res.body.products.map((p) => p.slug)).toEqual(['teddy-20cm', 'bunny-plush-bag-charm']);
    expect(res.headers['cache-control']).toBe('no-store');

    await api.db.update(products).set({ status: 'draft' }).where(eq(products.slug, 'teddy-20cm'));
    try {
      const hidden = await get<{ products: ProductSummary[] }>(url);
      expect(hidden.body.products.map((p) => p.slug)).toEqual(['bunny-plush-bag-charm']);
    } finally {
      await api.db
        .update(products)
        .set({ status: 'active' })
        .where(eq(products.slug, 'teddy-20cm'));
    }
  });

  it('validates the ID list', async () => {
    expect((await get('/api/catalog/product-cards')).status).toBe(400);
    expect((await get('/api/catalog/product-cards?ids=nope')).status).toBe(400);
    const many = Array.from(
      { length: 51 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    );
    expect((await get(`/api/catalog/product-cards?ids=${many.join(',')}`)).status).toBe(400);
  });
});

describe('storefront additions (Phase 3)', () => {
  it('returns tag counts for the filter sidebar, ignoring the tag filter itself', async () => {
    const all = await get<ProductListResponse>('/api/catalog/products?category=jewellery');
    expect(all.body.facets.tags.earrings).toBe(7);
    expect(all.body.facets.tags.pearl).toBe(2);
    const filtered = await get<ProductListResponse>(
      '/api/catalog/products?category=jewellery&tag=pearl',
    );
    expect(filtered.body.total).toBe(2);
    expect(filtered.body.facets.tags.earrings).toBe(7);
  });

  it('adds a gifts rail to the home data', async () => {
    const { body } = await get<HomeData>('/api/catalog/home');
    expect(body.gifts.length).toBeGreaterThan(0);
    expect(
      body.gifts.every((p) => p.tags.includes('gift pick') || p.categorySlug === 'hampers'),
    ).toBe(true);
  });

  it('exposes the public storefront settings and the live welcome offer', async () => {
    const { body } = await get<StorefrontSettings>('/api/catalog/settings');
    expect(body).toEqual({
      freeShippingThreshold: 799_00,
      shippingFee: 79_00,
      prepaidDiscount: 50_00,
      giftWrapFee: 49_00,
      codEnabled: true,
      codFee: 39_00,
      codMinOrder: 299_00,
      codMaxOrder: 3000_00,
      codFirstOrderAllowed: true,
      codBlockAfterRto: true,
      codPincodesLimited: false,
      onlinePaymentsEnabled: true,
      welcomeOffer: { code: 'HELLOBAE', discount: 100_00 },
    });
  });

  it('stores newsletter signups once, with consent', async () => {
    const post = (body: object) =>
      request(api.app).post('/api/newsletter').set('x-bb-client', 'web').send(body);
    expect((await post({ phone: '+91 98765 43210', consent: true })).status).toBe(201);
    expect((await post({ phone: '9876543210', consent: true })).status).toBe(201);
    expect((await post({ phone: '9876543210', consent: false })).status).toBe(400);
    const rows = await api.db.select().from(newsletterSignups);
    expect(rows.map((r) => r.phone)).toEqual(['9876543210']);
  });
});

describe('OR tag filter', () => {
  it('matches any of several styles, and combines with an AND tag', async () => {
    const either = await get<ProductListResponse>(
      '/api/catalog/products?category=jewellery&anyTag=huggies&anyTag=hoops',
    );
    expect(either.body.items.map((p) => p.slug).sort()).toEqual(
      ['gold-twist-chunky-hoops', 'pearl-drop-huggie-hoops'].sort(),
    );
    const gold = await get<ProductListResponse>(
      '/api/catalog/products?category=jewellery&anyTag=huggies&anyTag=hoops&tag=pearl',
    );
    expect(gold.body.items.map((p) => p.slug)).toEqual(['pearl-drop-huggie-hoops']);
  });
});
