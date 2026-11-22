/**
 * Gifting Studio (section 5.4): the box setup, the items that fit in a box, built-box resolution
 * for the quote, ready bundles and the gift finder.
 */
import {
  giftBoxPrice,
  type BundlesResponse,
  type CheckoutSettings,
  type FinderBudget,
  type FinderResponse,
  type GiftBoxInput,
  type GiftBoxItemView,
  type GiftItem,
  type GiftingConfig,
  type Paise,
  type QuoteProblem,
} from '@bb/shared';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import { bundles, categories, giftBoxes, giftWraps, products, variants } from '../db/schema';
import type { CatalogService } from './catalog';

export interface ResolvedBox {
  index: number;
  boxId: string;
  boxName: string;
  capacity: number;
  boxPrice: Paise;
  wrapId: string;
  wrapName: string;
  wrapPrice: Paise;
  items: (GiftBoxItemView & { sku: string })[];
  noteTo: string;
  noteFrom: string;
  noteMessage: string;
  hidePrices: boolean;
}

const imageOf = (images: readonly string[], index: number | null) =>
  images[index ?? 0] ?? images[0] ?? null;

/** Everything the builder needs: boxes, ribbons, saving tiers and the pickable items. */
export async function giftingConfig(db: Db, settings: CheckoutSettings): Promise<GiftingConfig> {
  const [boxRows, wrapRows, itemRows] = await Promise.all([
    db
      .select()
      .from(giftBoxes)
      .where(eq(giftBoxes.isActive, true))
      .orderBy(asc(giftBoxes.sort), asc(giftBoxes.capacity)),
    db.select().from(giftWraps).where(eq(giftWraps.isActive, true)).orderBy(asc(giftWraps.name)),
    db
      .select({ variant: variants, product: products })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .where(
        and(
          eq(variants.isActive, true),
          eq(products.status, 'active'),
          eq(products.isBoxEligible, true),
          eq(categories.isVisible, true),
          // Personalised pieces need a name, which a box line can't carry.
          isNull(products.personalisation),
        ),
      )
      .orderBy(asc(products.name), asc(variants.sort), asc(variants.price)),
  ]);

  // One item per product: its cheapest variant that is in stock (or the cheapest, sold out).
  const byProduct = new Map<string, (typeof itemRows)[number]>();
  for (const row of itemRows) {
    const best = byProduct.get(row.product.id);
    const better =
      !best ||
      (best.variant.stock <= 0 && row.variant.stock > 0) ||
      (best.variant.stock > 0 === row.variant.stock > 0 && row.variant.price < best.variant.price);
    if (better) byProduct.set(row.product.id, row);
  }
  const items: GiftItem[] = [...byProduct.values()].map(({ variant: v, product: p }) => ({
    variantId: v.id,
    productId: p.id,
    slug: p.slug,
    name: p.name,
    variantName: v.name,
    price: v.price,
    image: imageOf(p.images, v.imageIndex),
    category: p.giftItemCategory ?? 'other',
    stock: Math.max(0, v.stock),
  }));

  return {
    boxes: boxRows.map((b) => ({
      id: b.id,
      name: b.name,
      capacity: b.capacity,
      price: b.price,
      image: b.image,
    })),
    wraps: wrapRows.map((w) => ({ id: w.id, name: w.name, hex: w.hex, price: w.price })),
    tiers: settings.giftBoxSavingTiers,
    items,
  };
}

/**
 * Checks built boxes against the database: box and ribbon still offered, within capacity, every
 * item box-eligible and in stock (sharing one stock tally with the loose bag lines).
 */
export async function resolveBoxes(
  db: Db,
  input: readonly GiftBoxInput[],
  claimed: Map<string, number>,
): Promise<{ boxes: ResolvedBox[]; problems: QuoteProblem[] }> {
  if (input.length === 0) return { boxes: [], problems: [] };
  const variantIds = [...new Set(input.flatMap((b) => b.itemVariantIds))];
  const [boxRows, wrapRows, rows] = await Promise.all([
    db
      .select()
      .from(giftBoxes)
      .where(inArray(giftBoxes.id, [...new Set(input.map((b) => b.boxId))])),
    db
      .select()
      .from(giftWraps)
      .where(inArray(giftWraps.id, [...new Set(input.map((b) => b.wrapId))])),
    db
      .select({ variant: variants, product: products, categoryVisible: categories.isVisible })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .where(inArray(variants.id, variantIds)),
  ]);
  const boxById = new Map(boxRows.map((b) => [b.id, b]));
  const wrapById = new Map(wrapRows.map((w) => [w.id, w]));
  const rowById = new Map(rows.map((r) => [r.variant.id, r]));

  const boxes: ResolvedBox[] = [];
  const problems: QuoteProblem[] = [];

  const resolveOne = (b: GiftBoxInput, index: number): ResolvedBox | null => {
    /** Records the box's problem; returning it ends this box (`return fail(...)`). */
    const fail = (
      message: string,
      variantId = '',
      code: QuoteProblem['code'] = 'box_invalid',
    ): null => {
      problems.push({ index, box: true, variantId, code, message });
      return null;
    };
    const box = boxById.get(b.boxId);
    const wrap = wrapById.get(b.wrapId);
    if (!box?.isActive) return fail('This box size isn’t available any more.');
    if (!wrap?.isActive) return fail('This ribbon isn’t available any more. Pick another.');
    if (b.itemVariantIds.length > box.capacity) {
      return fail(`A ${box.name} holds ${box.capacity} items.`);
    }

    const units = new Map<string, number>();
    for (const id of b.itemVariantIds) units.set(id, (units.get(id) ?? 0) + 1);
    const items: ResolvedBox['items'] = [];
    for (const id of b.itemVariantIds) {
      const row = rowById.get(id);
      if (
        !row ||
        !row.variant.isActive ||
        row.product.status !== 'active' ||
        !row.categoryVisible
      ) {
        return fail('A piece in this box is no longer available.', id, 'unavailable');
      }
      if (!row.product.isBoxEligible || row.product.personalisation) {
        return fail(`${row.product.name} can’t go in a gift box.`, id);
      }
      items.push({
        variantId: id,
        productName: row.product.name,
        variantName: row.variant.name,
        sku: row.variant.sku,
        image: imageOf(row.product.images, row.variant.imageIndex),
        unitPrice: row.variant.price,
      });
    }
    for (const [id, n] of units) {
      const row = rowById.get(id);
      const left = (row?.variant.stock ?? 0) - (claimed.get(id) ?? 0);
      if (left < n) {
        return fail(
          left <= 0
            ? `${row?.product.name ?? 'A piece'} in your box just sold out.`
            : `Only ${left} of ${row?.product.name ?? 'a piece'} left for your box.`,
          id,
          left <= 0 ? 'out_of_stock' : 'insufficient_stock',
        );
      }
    }
    for (const [id, n] of units) claimed.set(id, (claimed.get(id) ?? 0) + n);
    return {
      index,
      boxId: box.id,
      boxName: box.name,
      capacity: box.capacity,
      boxPrice: box.price,
      wrapId: wrap.id,
      wrapName: wrap.name,
      wrapPrice: wrap.price,
      items,
      noteTo: b.noteTo,
      noteFrom: b.noteFrom,
      noteMessage: b.noteMessage,
      hidePrices: b.hidePrices,
    };
  };
  input.forEach((b, index) => {
    const done = resolveOne(b, index);
    if (done) boxes.push(done);
  });
  return { boxes, problems };
}

/** Ready-made bundles (normal products), optionally for one occasion. */
export async function readyBundles(
  db: Db,
  catalog: CatalogService,
  occasion: string | undefined,
): Promise<BundlesResponse> {
  const rows = await db
    .select({ productId: bundles.productId, occasions: bundles.occasions, inside: bundles.inside })
    .from(bundles);
  const cards = await catalog.productsByIds(rows.map((r) => r.productId));
  const byId = new Map(rows.map((r) => [r.productId, r]));
  const all = cards.flatMap((product) => {
    const meta = byId.get(product.id);
    return meta ? [{ product, occasions: meta.occasions, inside: meta.inside }] : [];
  });
  const occasions = [...new Set(all.flatMap((b) => b.occasions))];
  return {
    bundles: occasion ? all.filter((b) => b.occasions.includes(occasion)) : all,
    occasions,
  };
}

// ---------- gift finder ----------

/** Tags that suit each vibe (matched against product tags and the item's gift category). */
const VIBE_TAGS: Readonly<Record<string, readonly string[]>> = {
  coquette: ['coquette', 'pearl', 'bow', 'blush', 'heart'],
  'clean girl': ['clean girl', 'gold', 'hoops', 'glass'],
  'desi glam': ['desi glam', 'jhumkis', 'festive', 'potli'],
  'cosy homebody': ['self-care', 'teddy', 'plush', 'treats', 'scrunchies'],
  'college cutie': ['bag charms', 'charms', 'hair', 'tumblers', 'keychains', 'claw clips'],
  'old money': ['old money', 'pearl', 'watch', 'gold'],
};

/** Gift categories that suit each occasion (a lighter nudge than the vibe). */
const OCCASION_CATEGORIES: Readonly<Record<string, readonly string[]>> = {
  birthday: ['treats', 'tumblers', 'jewellery'],
  'bestie day': ['charms', 'hair', 'treats'],
  'just because': ['hair', 'charms', 'self-care'],
  anniversary: ['jewellery', 'self-care'],
  festive: ['jewellery', 'treats'],
  congrats: ['tumblers', 'jewellery', 'self-care'],
};

const BUDGET_CAP: Readonly<Record<FinderBudget, number | null>> = {
  under_999: 999_00,
  '1000_2000': 2000_00,
  over_2000: null,
};

/**
 * Three in-stock box items for her: scored by vibe tags and occasion, from different gift
 * categories where possible, priced so the items plus the smallest box that holds them fit the
 * budget. Deterministic (the same answers give the same picks).
 */
export function findGifts(
  config: GiftingConfig,
  tagsByProduct: ReadonlyMap<string, readonly string[]>,
  answers: { occasion: string; vibe: string; budget: FinderBudget },
): FinderResponse {
  const wantTags = VIBE_TAGS[answers.vibe] ?? [];
  const wantCats = OCCASION_CATEGORIES[answers.occasion] ?? [];
  const scored = config.items
    .filter((i) => i.stock > 0)
    .map((i) => {
      const tags = tagsByProduct.get(i.productId) ?? [];
      const vibeHits = wantTags.filter((t) => tags.includes(t) || i.category === t).length;
      const occasionHit = wantCats.includes(i.category) ? 1 : 0;
      return { item: i, score: vibeHits * 2 + occasionHit };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        (answers.budget === 'over_2000'
          ? b.item.price - a.item.price
          : a.item.price - b.item.price) ||
        a.item.name.localeCompare(b.item.name),
    );

  const box = [...config.boxes]
    .sort((a, b) => a.capacity - b.capacity)
    .find((b) => b.capacity >= 3);
  const cap = BUDGET_CAP[answers.budget];
  const boxPrice = box?.price ?? 0;
  const picks: GiftItem[] = [];
  const usedCats = new Set<string>();
  const PICKS = 3;
  const inStock = scored.map((x) => x.item);
  /** Adding `i` must leave room, within the budget, for the cheapest items that could finish. */
  const fits = (i: GiftItem) => {
    if (cap === null) return true;
    const chosen = boxPrice + picks.reduce((s, p) => s + p.price, 0) + i.price;
    const still = PICKS - picks.length - 1;
    const cheapest = inStock
      .filter((x) => x !== i && !picks.includes(x))
      .map((x) => x.price)
      .sort((a, b) => a - b)
      .slice(0, still)
      .reduce((s, n) => s + n, 0);
    return chosen + cheapest <= cap;
  };

  // First pass: different categories; second pass: fill any gaps.
  for (const pass of [true, false]) {
    for (const { item } of scored) {
      if (picks.length >= PICKS) break;
      if (picks.includes(item)) continue;
      if (pass && usedCats.has(item.category)) continue;
      if (!fits(item)) continue;
      picks.push(item);
      usedCats.add(item.category);
    }
  }
  const pricing = giftBoxPrice(
    { boxPrice, wrapPrice: 0, itemPrices: picks.map((p) => p.price) },
    config.tiers,
  );
  return { picks, boxId: box?.id ?? null, total: pricing.total };
}
