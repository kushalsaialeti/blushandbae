/**
 * The server-side quote (section 11.2). Every price, discount, fee and the COD decision is read
 * from the database and settings here; the browser only sends variant IDs, quantities and
 * personalisation (rule 4). Problems with a line are reported, never silently fixed.
 */
import {
  computeQuote,
  type CartItemInput,
  type CheckoutSettings,
  type CouponRecord,
  type GiftBoxInput,
  type PaymentMethod,
  type PersonalisationConfig,
  type Quote,
  type QuoteLineView,
  type QuoteProblem,
  type QuoteResponse,
} from '@bb/shared';
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import { categories, coupons, products, variants } from '../db/schema';
import { getCodProfile, hasPlacedOrder } from './customers';
import { resolveBoxes, type ResolvedBox } from './gifting';

export interface ResolvedLine extends QuoteLineView {
  sku: string;
  stock: number;
}

export interface QuoteInputs {
  items: readonly CartItemInput[];
  giftBoxes?: readonly GiftBoxInput[];
  couponCode?: string | undefined;
  pincode?: string | undefined;
  phone?: string | undefined;
  paymentMethod: PaymentMethod;
  giftWrap: boolean;
  userId: string | null;
}

export interface QuoteResult {
  response: QuoteResponse;
  lines: ResolvedLine[];
  boxes: ResolvedBox[];
  quote: Quote;
  settings: CheckoutSettings;
}

interface VariantRow {
  variant: typeof variants.$inferSelect;
  product: typeof products.$inferSelect;
  categoryVisible: boolean;
}

function personalisationProblem(
  config: PersonalisationConfig | null,
  value: CartItemInput['personalisation'],
): string | null {
  if (!config) return value ? 'This piece can’t be personalised.' : null;
  if (!value) return `Add the name to print (${config.label}).`;
  if (value.text.length > config.maxLength) {
    return `Names on this piece are up to ${config.maxLength} characters.`;
  }
  if (!config.fonts.includes(value.font)) return 'Choose one of the fonts offered.';
  return null;
}

/** Resolves bag lines against the database: current price, stock and personalisation rules. */
export async function resolveLines(
  db: Db,
  items: readonly CartItemInput[],
  /** Units already claimed per variant; lines and boxes share one tally. */
  claimed = new Map<string, number>(),
): Promise<{ lines: ResolvedLine[]; problems: QuoteProblem[] }> {
  const ids = [...new Set(items.map((i) => i.variantId))];
  const rows: VariantRow[] = ids.length
    ? await db
        .select({ variant: variants, product: products, categoryVisible: categories.isVisible })
        .from(variants)
        .innerJoin(products, eq(products.id, variants.productId))
        .innerJoin(categories, eq(categories.id, products.categoryId))
        .where(inArray(variants.id, ids))
    : [];
  const byId = new Map(rows.map((r) => [r.variant.id, r]));

  const lines: ResolvedLine[] = [];
  const problems: QuoteProblem[] = [];

  items.forEach((item, index) => {
    const row = byId.get(item.variantId);
    const problem = (code: QuoteProblem['code'], message: string, available?: number) => {
      problems.push({
        index,
        variantId: item.variantId,
        code,
        message,
        ...(available === undefined ? {} : { available }),
      });
    };
    if (!row || !row.variant.isActive || row.product.status !== 'active' || !row.categoryVisible) {
      problem('unavailable', 'This piece is no longer available.');
      return;
    }
    const { variant: v, product: p } = row;
    const name = p.name;
    const pz = personalisationProblem(p.personalisation ?? null, item.personalisation);
    if (pz) {
      problem(
        p.personalisation && !item.personalisation
          ? 'personalisation_required'
          : 'personalisation_invalid',
        pz,
      );
      return;
    }
    const left = v.stock - (claimed.get(v.id) ?? 0);
    if (left <= 0) {
      problem('out_of_stock', `${name} is sold out.`, 0);
      return;
    }
    if (item.quantity > left) {
      problem(
        'insufficient_stock',
        `Only ${left} ${left === 1 ? 'piece' : 'pieces'} of ${name} left.`,
        left,
      );
      return;
    }
    claimed.set(v.id, (claimed.get(v.id) ?? 0) + item.quantity);
    const imageIndex = v.imageIndex ?? 0;
    lines.push({
      index,
      variantId: v.id,
      productId: p.id,
      productSlug: p.slug,
      productName: name,
      variantName: v.name,
      sku: v.sku,
      image: p.images[imageIndex] ?? p.images[0] ?? null,
      unitPrice: v.price,
      mrp: v.mrp,
      quantity: item.quantity,
      lineTotal: v.price * item.quantity,
      stock: v.stock,
      personalisation: item.personalisation
        ? { text: item.personalisation.text, font: item.personalisation.font }
        : null,
    });
  });
  return { lines, problems };
}

export async function findCoupon(db: Db, code: string): Promise<CouponRecord | null> {
  const [c] = await db
    .select()
    .from(coupons)
    .where(eq(coupons.code, code.trim().toUpperCase()))
    .limit(1);
  if (!c) return null;
  return {
    code: c.code,
    type: c.type,
    value: c.value,
    maxDiscount: c.maxDiscount,
    minOrder: c.minOrder,
    maxUses: c.maxUses,
    usedCount: c.usedCount,
    firstOrderOnly: c.firstOrderOnly,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    isActive: c.isActive,
  };
}

/** Prices a bag for the given shopper. Used by POST /checkout/quote and POST /orders. */
export async function quoteBag(
  db: Db,
  settings: CheckoutSettings,
  input: QuoteInputs,
  now: Date,
): Promise<QuoteResult> {
  const who = { userId: input.userId, phone: input.phone ?? null };
  // Loose lines first, then boxes, sharing one stock tally.
  const claimed = new Map<string, number>();
  const resolved = await resolveLines(db, input.items, claimed);
  const built = await resolveBoxes(db, input.giftBoxes ?? [], claimed);
  const lines = resolved.lines;
  const boxes = built.boxes;
  const problems = [...resolved.problems, ...built.problems];
  const [couponRecord, customer, placed] = await Promise.all([
    input.couponCode ? findCoupon(db, input.couponCode) : Promise.resolve(null),
    getCodProfile(db, who),
    hasPlacedOrder(db, who),
  ]);

  const quote = computeQuote({
    settings,
    lines: lines.map((l) => ({
      variantId: l.variantId,
      unitPrice: l.unitPrice,
      quantity: l.quantity,
    })),
    giftBoxes: boxes.map((b) => ({
      boxPrice: b.boxPrice,
      wrapPrice: b.wrapPrice,
      itemPrices: b.items.map((i) => i.unitPrice),
    })),
    coupon: input.couponCode ? { code: input.couponCode, record: couponRecord } : null,
    giftWrap: input.giftWrap,
    pincode: input.pincode,
    paymentMethod: input.paymentMethod,
    customer,
    isFirstOrder: !placed,
    now,
  });

  const d = quote.cod.decision;
  const response: QuoteResponse = {
    lines: lines.map(({ sku: _sku, stock: _stock, ...view }) => view),
    boxes: boxes.map((b, i) => {
      const price = quote.boxes[i];
      return {
        index: b.index,
        boxId: b.boxId,
        boxName: b.boxName,
        capacity: b.capacity,
        wrapName: b.wrapName,
        items: b.items.map(({ sku: _sku, ...item }) => item),
        boxPrice: b.boxPrice,
        wrapPrice: b.wrapPrice,
        itemsTotal: price?.itemsTotal ?? 0,
        savingPercent: price?.savingPercent ?? 0,
        saving: price?.saving ?? 0,
        total: price?.total ?? 0,
        noteTo: b.noteTo,
        noteFrom: b.noteFrom,
        noteMessage: b.noteMessage,
        hidePrices: b.hidePrices,
      };
    }),
    problems,
    subtotal: quote.subtotal,
    coupon: quote.coupon,
    couponDiscount: quote.couponDiscount,
    shippingFee: quote.shippingFee,
    freeShippingRemaining: quote.freeShippingRemaining,
    giftWrapFee: quote.giftWrapFee,
    online: quote.online,
    cod: d.eligible
      ? { available: true, fee: d.fee, total: quote.cod.total, message: d.message }
      : {
          available: false,
          fee: quote.cod.fee,
          total: quote.cod.total,
          reason: d.reason,
          message: d.message,
        },
    selected: quote.selected,
  };
  return { response, lines, boxes, quote, settings };
}
