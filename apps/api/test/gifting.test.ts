import type {
  BundlesResponse,
  CreateOrderResponse,
  FinderResponse,
  GiftingConfig,
  OrderView,
  ProductDetail,
  QuoteResponse,
} from '@bb/shared';
import { FINDER_BUDGETS, FINDER_OCCASIONS, FINDER_VIBES } from '@bb/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { giftBoxLines, giftWraps, orderItems, orders, variants } from '../src/db/schema';
import { expireOrders } from '../src/services/orders';
import { client, createTestApi, shopper, type TestApi } from './helpers';

let api: TestApi;
let config: GiftingConfig;
beforeAll(async () => {
  api = await createTestApi();
  config = (await request(api.app).get('/api/gifting/config')).body as GiftingConfig;
});
afterAll(async () => {
  await api.close();
});

const box = (name: string) => {
  const b = config.boxes.find((x) => x.name === name);
  if (!b) throw new Error(`no box ${name}`);
  return b;
};
const wrap = (name: string) => {
  const w = config.wraps.find((x) => x.name === name);
  if (!w) throw new Error(`no wrap ${name}`);
  return w;
};
const item = (slug: string) => {
  const i = config.items.find((x) => x.slug === slug);
  if (!i) throw new Error(`no item ${slug}`);
  return i;
};

const SIX = [
  'pearl-drop-huggie-hoops',
  'bunny-plush-bag-charm',
  'satin-bow-claw-clips-set-of-3',
  'mini-rose-perfume-10ml',
  'kitkat-mini-bouquet',
  'teddy-20cm',
];

function classicBox(extra: Record<string, unknown> = {}) {
  return {
    boxId: box('classic box').id,
    wrapId: wrap('deep rose').id,
    itemVariantIds: SIX.map((s) => item(s).variantId),
    noteTo: 'riya',
    noteFrom: 'meher',
    noteMessage: 'happy 21st to my forever person',
    hidePrices: true,
    ...extra,
  };
}

const quote = async (body: object) =>
  (await client(api.app).post('/api/checkout/quote', body)).body as QuoteResponse;

let phone = 9300000000;
function orderBody(extra: Record<string, unknown>) {
  phone += 1;
  const p = String(phone);
  return {
    items: [],
    paymentMethod: 'cod',
    contact: { name: 'meher', phone: p, email: 'meher@example.com' },
    shippingAddress: {
      name: 'riya',
      phone: p,
      line1: '4b rose residency, jubilee hills',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500033',
    },
    ...extra,
  };
}

describe('GET /gifting/config', () => {
  it('lists the boxes, ribbons, saving tiers and box items from the setup', () => {
    expect(config.boxes.map((b) => [b.name, b.capacity, b.price])).toEqual([
      ['mini box', 3, 149_00],
      ['classic box', 6, 199_00],
      ['grand box', 9, 299_00],
    ]);
    expect(config.wraps.map((w) => w.name).sort()).toEqual([
      'blush satin',
      'deep rose',
      'ivory & gold',
    ]);
    expect(config.tiers).toEqual([
      { minItems: 4, percent: 8 },
      { minItems: 6, percent: 12 },
    ]);
    // One item per product; personalised pieces (a name tumbler) can't go in a box.
    const slugs = config.items.map((i) => i.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs).not.toContain('personalised-name-tumbler-600ml');
    expect(slugs).toContain('glass-can-tumbler-bamboo-lid');
    expect(item('pearl-drop-huggie-hoops')).toMatchObject({ category: 'jewellery', price: 649_00 });
  });
});

describe('GET /gifting/bundles', () => {
  it('lists ready bundles as normal products, filterable by occasion', async () => {
    const all = (await request(api.app).get('/api/gifting/bundles')).body as BundlesResponse;
    expect(all.bundles).toHaveLength(5);
    expect(all.occasions).toEqual(
      expect.arrayContaining(['birthday', 'bestie', 'anniversary', 'rakhi & diwali', 'under ₹999']),
    );
    const bestie = all.bundles.find((b) => b.product.slug === 'the-bestie-box');
    expect(bestie).toMatchObject({
      inside: 'huggies · bag charm · KitKat bouquet · note',
      product: { price: 1149_00, mrp: 1296_00 },
    });
    expect(bestie?.product.quickAddVariantId).toBeTruthy();

    const birthday = (await request(api.app).get('/api/gifting/bundles?occasion=birthday'))
      .body as BundlesResponse;
    expect(birthday.bundles.map((b) => b.product.slug).sort()).toEqual([
      'birthday-girl-box',
      'pamper-me-box',
      'the-bestie-box',
    ]);
  });
});

describe('POST /gifting/finder', () => {
  const find = async (answers: object) => client(api.app).post('/api/gifting/finder', answers);

  it('picks three in-stock items for her vibe that fit the budget with the box', async () => {
    const res = await find({ occasion: 'birthday', vibe: 'coquette', budget: 'under_999' });
    expect(res.status).toBe(200);
    const r = res.body as FinderResponse;
    expect(r.picks).toHaveLength(3);
    expect(r.boxId).toBe(box('mini box').id);
    expect(r.total).toBeLessThanOrEqual(999_00);
    expect(r.total).toBe(149_00 + r.picks.reduce((s, p) => s + p.price, 0));
    // The same answers always give the same picks.
    const again = (await find({ occasion: 'birthday', vibe: 'coquette', budget: 'under_999' }))
      .body as FinderResponse;
    expect(again.picks.map((p) => p.variantId)).toEqual(r.picks.map((p) => p.variantId));
  });

  it('always fills a box within the budget, for every answer', async () => {
    for (const vibe of FINDER_VIBES) {
      for (const occasion of FINDER_OCCASIONS) {
        for (const budget of FINDER_BUDGETS) {
          const r = (await find({ occasion, vibe, budget })).body as FinderResponse;
          expect(r.picks, `${vibe} / ${occasion} / ${budget}`).toHaveLength(3);
          if (budget === 'under_999') expect(r.total).toBeLessThanOrEqual(999_00);
          if (budget === '1000_2000') expect(r.total).toBeLessThanOrEqual(2000_00);
        }
      }
    }
  });

  it('follows the vibe', async () => {
    const desi = (await find({ occasion: 'festive', vibe: 'desi glam', budget: 'over_2000' }))
      .body as FinderResponse;
    expect(desi.picks.map((p) => p.slug)).toContain('kundan-mini-jhumkis');
  });

  it('validates the answers', async () => {
    expect((await find({ occasion: 'birthday', vibe: 'goth', budget: 'under_999' })).status).toBe(
      400,
    );
  });
});

describe('a built box in the quote', () => {
  it('prices box + items − 12% at 6 items, as one bag line', async () => {
    const q = await quote({ giftBoxes: [classicBox()], pincode: '500033' });
    expect(q.problems).toEqual([]);
    const items = SIX.reduce((s, slug) => s + item(slug).price, 0);
    const saving = Math.floor((items * 12) / 100);
    expect(q.boxes).toEqual([
      expect.objectContaining({
        boxName: 'classic box',
        wrapName: 'deep rose',
        itemsTotal: items,
        savingPercent: 12,
        saving,
        total: 199_00 + items - saving,
        noteTo: 'riya',
      }),
    ]);
    expect(q.boxes[0]?.items).toHaveLength(6);
    expect(q.subtotal).toBe(199_00 + items - saving);
  });

  it('saves 8% at 4 items and nothing below', async () => {
    const four = await quote({
      giftBoxes: [classicBox({ itemVariantIds: SIX.slice(0, 4).map((s) => item(s).variantId) })],
    });
    expect(four.boxes[0]?.savingPercent).toBe(8);
    const three = await quote({
      giftBoxes: [classicBox({ itemVariantIds: SIX.slice(0, 3).map((s) => item(s).variantId) })],
    });
    expect(three.boxes[0]?.saving).toBe(0);
  });

  it('reports boxes that are over capacity, hold ineligible items or use a retired ribbon', async () => {
    const mini = await quote({
      giftBoxes: [classicBox({ boxId: box('mini box').id })],
    });
    expect(mini.problems[0]).toMatchObject({ box: true, index: 0, code: 'box_invalid' });
    expect(mini.problems[0]?.message).toBe('A mini box holds 3 items.');

    const detail = (
      await request(api.app).get('/api/catalog/products/personalised-name-tumbler-600ml')
    ).body as { product: ProductDetail };
    const named = await quote({
      giftBoxes: [classicBox({ itemVariantIds: [detail.product.variants[0]?.id ?? ''] })],
    });
    expect(named.problems[0]?.message).toMatch(/can’t go in a gift box/);

    const ribbon = wrap('ivory & gold');
    await api.db.update(giftWraps).set({ isActive: false }).where(eq(giftWraps.id, ribbon.id));
    try {
      const retired = await quote({ giftBoxes: [classicBox({ wrapId: ribbon.id })] });
      expect(retired.problems[0]?.message).toMatch(/ribbon isn’t available/);
    } finally {
      await api.db.update(giftWraps).set({ isActive: true }).where(eq(giftWraps.id, ribbon.id));
    }
  });

  it('shares stock between loose lines and box items', async () => {
    const charm = item('cherry-bow-keychain');
    await api.db.update(variants).set({ stock: 1 }).where(eq(variants.id, charm.variantId));
    try {
      const q = await quote({
        items: [{ variantId: charm.variantId, quantity: 1 }],
        giftBoxes: [classicBox({ itemVariantIds: [charm.variantId] })],
      });
      expect(q.lines).toHaveLength(1);
      expect(q.problems).toEqual([
        expect.objectContaining({ box: true, code: 'out_of_stock', variantId: charm.variantId }),
      ]);
    } finally {
      await api.db.update(variants).set({ stock: 40 }).where(eq(variants.id, charm.variantId));
    }
  });
});

describe('ordering a built box', () => {
  it('stores the box, its contents and the note; takes stock for each item', async () => {
    const huggie = item('pearl-drop-huggie-hoops');
    const [before] = await api.db.select().from(variants).where(eq(variants.id, huggie.variantId));
    const res = await (
      await shopper(api.app)
    ).post('/api/orders', orderBody({ giftBoxes: [classicBox()] }));
    expect(res.status).toBe(201);
    const created = res.body as CreateOrderResponse;
    const [after] = await api.db.select().from(variants).where(eq(variants.id, huggie.variantId));
    expect(after?.stock).toBe((before?.stock ?? 0) - 1);

    const [o] = await api.db.select().from(orders).where(eq(orders.number, created.order.number));
    const lines = await api.db
      .select()
      .from(giftBoxLines)
      .where(eq(giftBoxLines.orderId, o?.id ?? ''));
    expect(lines).toEqual([
      expect.objectContaining({
        boxName: 'classic box',
        wrapName: 'deep rose',
        noteTo: 'riya',
        noteFrom: 'meher',
        noteMessage: 'happy 21st to my forever person',
        hidePrices: true,
      }),
    ]);
    const items = await api.db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, o?.id ?? ''));
    expect(items).toHaveLength(6);
    expect(items.every((i) => i.giftBoxLineId === lines[0]?.id)).toBe(true);

    const view = (
      await request(api.app).get(`/api/orders/${created.order.number}?t=${created.accessToken}`)
    ).body as { order: OrderView };
    expect(view.order.full?.items).toEqual([]);
    expect(view.order.full?.boxes).toEqual([
      expect.objectContaining({
        boxName: 'classic box',
        noteMessage: 'happy 21st to my forever person',
        items: expect.arrayContaining([
          expect.objectContaining({ productName: 'Pearl Drop Huggie Hoops' }),
        ]) as unknown,
      }),
    ]);
    expect(view.order.full?.boxes[0]?.items).toHaveLength(6);
  });

  it('puts box items back when an unpaid box order expires', async () => {
    const teddy = item('teddy-20cm');
    const [before] = await api.db.select().from(variants).where(eq(variants.id, teddy.variantId));
    const res = await (
      await shopper(api.app)
    ).post('/api/orders', orderBody({ paymentMethod: 'online', giftBoxes: [classicBox()] }));
    expect(res.status).toBe(201);
    await expireOrders(api.db, new Date(Date.now() + 31 * 60_000));
    const [after] = await api.db.select().from(variants).where(eq(variants.id, teddy.variantId));
    expect(after?.stock).toBe(before?.stock);
  });
});
