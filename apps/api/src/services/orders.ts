/**
 * Orders, stock and payments (section 11.3).
 * - Creating an order re-prices the bag and reserves stock in one transaction with conditional
 *   updates (stock >= qty); if any line fails nothing is created.
 * - COD orders are confirmed at once; online orders wait in pending_payment until the payment is
 *   verified (signature or webhook, whichever comes first) or they expire.
 * - Confirmation is idempotent: only pending_payment → confirmed, once.
 */
import {
  CUSTOMER_TIMELINE,
  formatOrderNumber,
  type CheckoutSettings,
  type CreateOrderInput,
  type OrderView,
  type QuoteProblem,
} from '@bb/shared';
import { and, asc, eq, gte, lte, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { coupons, giftBoxLines, orderEvents, orderItems, orders, variants } from '../db/schema';
import { HttpError } from '../lib/http';
import { quoteBag, type QuoteResult } from './checkout';
import { stockContext } from './stock';

type OrderRow = typeof orders.$inferSelect;

export class StockError extends Error {
  constructor(readonly problems: QuoteProblem[]) {
    super('stock');
    this.name = 'StockError';
  }
}

async function nextOrderNumber(db: Db): Promise<string> {
  const [row] = await db
    .select({ n: sql<string>`nextval('order_number_seq')::text` })
    .from(sql`(values (1)) as one(x)`);
  return formatOrderNumber(Number(row?.n));
}

/** Units per variant across lines (two personalised lines can share a variant). */
function unitsByVariant(items: readonly { variantId: string; quantity: number }[]) {
  const units = new Map<string, number>();
  for (const i of items) units.set(i.variantId, (units.get(i.variantId) ?? 0) + i.quantity);
  return units;
}

/**
 * Takes stock for every variant or throws StockError naming the ones that ran out. Run inside a
 * transaction so a failure rolls back the variants already taken.
 */
async function reserveStock(
  tx: Db,
  items: readonly { variantId: string; quantity: number; index?: number; name?: string }[],
): Promise<void> {
  const problems: QuoteProblem[] = [];
  for (const [variantId, qty] of unitsByVariant(items)) {
    const done = await tx
      .update(variants)
      .set({ stock: sql`${variants.stock} - ${qty}` })
      .where(and(eq(variants.id, variantId), eq(variants.isActive, true), gte(variants.stock, qty)))
      .returning({ id: variants.id });
    if (done.length === 0) {
      const [v] = await tx
        .select({ stock: variants.stock })
        .from(variants)
        .where(eq(variants.id, variantId));
      const first = items.find((i) => i.variantId === variantId);
      const left = v?.stock ?? 0;
      problems.push({
        index: first?.index ?? 0,
        variantId,
        code: left > 0 ? 'insufficient_stock' : 'out_of_stock',
        message:
          left > 0
            ? `Only ${left} ${left === 1 ? 'piece' : 'pieces'} of ${first?.name ?? 'this piece'} left.`
            : `${first?.name ?? 'This piece'} just sold out.`,
        available: left,
      });
    }
  }
  if (problems.length) throw new StockError(problems);
}

/**
 * Puts an order's stock back. Run inside the transaction that cancels it; `reason` goes to the
 * stock ledger.
 */
async function restock(
  tx: Db,
  orderId: string,
  reason: 'order_cancelled' | 'order_expired' | 'returned' = 'order_cancelled',
): Promise<void> {
  const [o] = await tx.select({ number: orders.number }).from(orders).where(eq(orders.id, orderId));
  await stockContext(tx, reason, o?.number ?? null);
  const items = await tx
    .select({ variantId: orderItems.variantId, quantity: orderItems.quantity })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));
  for (const [variantId, qty] of unitsByVariant(items)) {
    await tx
      .update(variants)
      .set({ stock: sql`${variants.stock} + ${qty}` })
      .where(eq(variants.id, variantId));
  }
}

async function addEvent(tx: Db, orderId: string, type: string, note?: string): Promise<void> {
  await tx.insert(orderEvents).values({ orderId, type, note: note ?? null });
}

/** Coupon used_count goes up only when an order is confirmed (section 11.3). */
async function countCouponUse(tx: Db, code: string | null): Promise<void> {
  if (!code) return;
  await tx
    .update(coupons)
    .set({ usedCount: sql`${coupons.usedCount} + 1` })
    .where(eq(coupons.code, code));
}

export interface CreatedOrder {
  order: OrderRow;
  quote: QuoteResult;
}

/** POST /orders: price on the server, reserve stock, create the order (one transaction). */
export async function createOrder(
  db: Db,
  settings: CheckoutSettings,
  input: CreateOrderInput,
  who: { userId: string | null },
  now: Date,
): Promise<CreatedOrder> {
  try {
    return await db.transaction(async (tx) => {
      // Orders using the same coupon take turns, so each one sees the uses the others hold.
      if (input.couponCode) {
        await tx
          .select({ id: coupons.id })
          .from(coupons)
          .where(eq(coupons.code, input.couponCode.trim().toUpperCase()))
          .for('update');
      }
      const quote = await quoteBag(
        tx,
        settings,
        {
          items: input.items,
          giftBoxes: input.giftBoxes,
          couponCode: input.couponCode,
          pincode: input.shippingAddress.pincode,
          phone: input.contact.phone,
          email: input.contact.email,
          paymentMethod: input.paymentMethod,
          giftWrap: input.giftWrap,
          userId: who.userId,
        },
        now,
      );
      const r = quote.response;
      if (r.problems.length) {
        throw new HttpError(
          409,
          'bag_changed',
          r.problems[0]?.message ?? 'Some items in your bag changed.',
          undefined,
          { problems: r.problems, quote: r },
        );
      }
      if (input.paymentMethod === 'cod' && !r.cod.available) {
        throw new HttpError(422, 'cod_unavailable', r.cod.message, undefined, {
          reason: r.cod.reason,
        });
      }
      if (input.paymentMethod === 'online' && !r.online.available) {
        throw new HttpError(
          422,
          'online_unavailable',
          'Online payment isn’t available right now. Choose cash on delivery.',
        );
      }
      const total = r.selected.total;
      if (input.expectedTotal !== undefined && input.expectedTotal !== total) {
        throw new HttpError(
          409,
          'total_changed',
          'Your total changed. Please check it before paying.',
          undefined,
          { quote: r },
        );
      }

      // The number first, so the stock ledger can name the order that took the units.
      const number = await nextOrderNumber(tx);
      await stockContext(tx, 'order', number);
      await reserveStock(tx, [
        ...quote.lines.map((l) => ({
          variantId: l.variantId,
          quantity: l.quantity,
          index: l.index,
          name: l.productName,
        })),
        ...quote.boxes.flatMap((b) =>
          b.items.map((i) => ({
            variantId: i.variantId,
            quantity: 1,
            index: b.index,
            name: i.productName,
          })),
        ),
      ]);

      const isCod = input.paymentMethod === 'cod';
      const couponCode = r.coupon?.status === 'applied' ? r.coupon.code : null;
      const a = input.shippingAddress;
      const [order] = await tx
        .insert(orders)
        .values({
          number,
          userId: who.userId,
          customerName: input.contact.name,
          email: input.contact.email,
          phone: input.contact.phone,
          shippingAddress: {
            name: a.name,
            phone: a.phone,
            line1: a.line1,
            ...(a.line2 ? { line2: a.line2 } : {}),
            city: a.city,
            state: a.state,
            pincode: a.pincode,
          },
          status: isCod ? 'confirmed' : 'pending_payment',
          paymentMethod: input.paymentMethod,
          paymentStatus: 'pending',
          subtotal: r.subtotal,
          couponCode,
          couponDiscount: r.couponDiscount,
          shippingFee: r.shippingFee,
          giftWrapFee: r.giftWrapFee,
          giftNote: input.giftWrap && input.giftNote ? input.giftNote : null,
          prepaidDiscount: isCod ? 0 : r.online.prepaidDiscount,
          codFee: isCod ? r.cod.fee : 0,
          total,
          expiresAt: isCod
            ? null
            : new Date(now.getTime() + settings.paymentWindowMinutes * 60_000),
        })
        .returning();
      if (!order) throw new Error('order insert returned nothing');

      if (quote.lines.length) {
        await tx.insert(orderItems).values(
          quote.lines.map((l) => ({
            orderId: order.id,
            variantId: l.variantId,
            productName: l.productName,
            variantName: l.variantName,
            sku: l.sku,
            image: l.image,
            unitPrice: l.unitPrice,
            quantity: l.quantity,
            personalisation: l.personalisation,
          })),
        );
      }
      // One gift_box_lines row per built box; its items point to it (section 9).
      for (const [i, b] of quote.boxes.entries()) {
        const [line] = await tx
          .insert(giftBoxLines)
          .values({
            orderId: order.id,
            boxId: b.boxId,
            boxName: b.boxName,
            boxPrice: b.boxPrice,
            wrapName: b.wrapName,
            wrapPrice: b.wrapPrice,
            noteTo: b.noteTo,
            noteFrom: b.noteFrom,
            noteMessage: b.noteMessage,
            hidePrices: b.hidePrices,
            bundleSaving: quote.quote.boxes[i]?.saving ?? 0,
          })
          .returning({ id: giftBoxLines.id });
        if (!line) throw new Error('gift box insert returned nothing');
        await tx.insert(orderItems).values(
          b.items.map((item) => ({
            orderId: order.id,
            variantId: item.variantId,
            productName: item.productName,
            variantName: item.variantName,
            sku: item.sku,
            image: item.image,
            unitPrice: item.unitPrice,
            quantity: 1,
            personalisation: null,
            giftBoxLineId: line.id,
          })),
        );
      }
      await addEvent(tx, order.id, 'created', input.paymentMethod);
      if (isCod) {
        await addEvent(tx, order.id, 'confirmed', 'cash on delivery');
        await countCouponUse(tx, couponCode);
      }
      return { order, quote };
    });
  } catch (err: unknown) {
    if (err instanceof StockError) {
      throw new HttpError(
        409,
        'out_of_stock',
        err.problems[0]?.message ?? 'Something in your bag just sold out.',
        undefined,
        { problems: err.problems },
      );
    }
    throw err;
  }
}

/** Stores the gateway order ID on a freshly created online order. */
export async function attachGatewayOrder(db: Db, orderId: string, gatewayOrderId: string) {
  await db.update(orders).set({ gatewayOrderId }).where(eq(orders.id, orderId));
}

/** Cancels an unpaid order and puts its stock back (gateway failure, expiry). */
export async function cancelPending(
  db: Db,
  orderId: string,
  reason: 'expired' | 'gateway_error',
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const done = await tx
      .update(orders)
      .set({ status: 'cancelled', paymentStatus: 'failed', expiresAt: null })
      .where(and(eq(orders.id, orderId), eq(orders.status, 'pending_payment')))
      .returning({ id: orders.id });
    if (done.length === 0) return false;
    await restock(tx, orderId, reason === 'expired' ? 'order_expired' : 'order_cancelled');
    await addEvent(tx, orderId, 'cancelled', reason);
    return true;
  });
}

/**
 * Cancels every unpaid order whose payment window has passed. Runs every 60 s. `reconcile` asks
 * the gateway first whether a payment came through after all (a late webhook): 'paid' means it
 * confirmed the order, 'wait' keeps it for the next round (gateway unreachable).
 */
export async function expireOrders(
  db: Db,
  now: Date,
  reconcile?: (order: OrderRow) => Promise<'paid' | 'wait' | 'cancel'>,
): Promise<number> {
  const due = await db
    .select()
    .from(orders)
    .where(and(eq(orders.status, 'pending_payment'), lte(orders.expiresAt, now)));
  let n = 0;
  for (const o of due) {
    if (reconcile && o.gatewayOrderId) {
      // An hour past expiry, stop waiting for an unreachable gateway; a payment that still
      // arrives is flagged for a refund (or revives the order if stock allows).
      const overdue = o.expiresAt !== null && now.getTime() - o.expiresAt.getTime() > 60 * 60_000;
      const verdict = await reconcile(o);
      if (verdict === 'paid' || (verdict === 'wait' && !overdue)) continue;
    }
    if (await cancelPending(db, o.id, 'expired')) n += 1;
  }
  return n;
}

export type ConfirmOutcome = 'confirmed' | 'already_paid' | 'paid_after_cancel' | 'not_found';
export type ConfirmSource = 'verify' | 'webhook' | 'reconcile';

/**
 * Marks an online order paid, idempotently. A payment that lands after the order expired
 * revives it when the stock is still there; otherwise the order stays cancelled, marked paid,
 * with an event for the team to refund.
 */
export async function confirmPayment(
  db: Db,
  match: { gatewayOrderId: string },
  gatewayPaymentId: string,
  source: ConfirmSource,
): Promise<{ outcome: ConfirmOutcome; order: OrderRow | null }> {
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(orders)
      .set({ status: 'confirmed', paymentStatus: 'paid', gatewayPaymentId, expiresAt: null })
      .where(
        and(eq(orders.gatewayOrderId, match.gatewayOrderId), eq(orders.status, 'pending_payment')),
      )
      .returning();
    if (updated) {
      await addEvent(tx, updated.id, 'confirmed', `paid (${source})`);
      await countCouponUse(tx, updated.couponCode);
      return { outcome: 'confirmed', order: updated };
    }

    const [current] = await tx
      .select()
      .from(orders)
      .where(eq(orders.gatewayOrderId, match.gatewayOrderId))
      .limit(1);
    if (!current) return { outcome: 'not_found', order: null };
    if (current.paymentStatus === 'paid') return { outcome: 'already_paid', order: current };

    if (current.status === 'cancelled') {
      const items = await tx
        .select({ variantId: orderItems.variantId, quantity: orderItems.quantity })
        .from(orderItems)
        .where(eq(orderItems.orderId, current.id));
      const revived = await tx
        .transaction(async (sp) => {
          await stockContext(sp, 'payment_revived', current.number);
          await reserveStock(sp, items);
          return true;
        })
        .catch((err: unknown) => {
          if (err instanceof StockError) return false;
          throw err;
        });
      const [after] = await tx
        .update(orders)
        .set(
          revived
            ? { status: 'confirmed', paymentStatus: 'paid', gatewayPaymentId }
            : { paymentStatus: 'paid', gatewayPaymentId },
        )
        .where(eq(orders.id, current.id))
        .returning();
      if (revived) {
        await addEvent(tx, current.id, 'confirmed', `paid after expiry (${source})`);
        await countCouponUse(tx, current.couponCode);
        return { outcome: 'confirmed', order: after ?? current };
      }
      await addEvent(tx, current.id, 'paid_after_cancel', `needs refund (${source})`);
      return { outcome: 'paid_after_cancel', order: after ?? current };
    }
    return { outcome: 'already_paid', order: current };
  });
}

export async function findOrderByNumber(db: Db, number: string): Promise<OrderRow | null> {
  const [o] = await db.select().from(orders).where(eq(orders.number, number)).limit(1);
  return o ?? null;
}

export async function recordPaymentFailure(db: Db, orderId: string, reason: string | undefined) {
  await addEvent(db, orderId, 'payment_failed', reason?.slice(0, 300));
}

/** The customer's view of an order. `full` adds the items, totals and address. */
export async function orderView(db: Db, order: OrderRow, full: boolean): Promise<OrderView> {
  const events = await db
    .select({ type: orderEvents.type, at: orderEvents.createdAt })
    .from(orderEvents)
    .where(eq(orderEvents.orderId, order.id))
    .orderBy(asc(orderEvents.createdAt));
  const firstAt = (type: string) => events.find((e) => e.type === type)?.at.toISOString() ?? null;
  const timeline = CUSTOMER_TIMELINE.map((status) => ({ status, at: firstAt(status) }));

  let fullView: OrderView['full'] = null;
  if (full) {
    const [items, boxRows] = await Promise.all([
      db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id))
        .orderBy(asc(orderItems.productName)),
      db.select().from(giftBoxLines).where(eq(giftBoxLines.orderId, order.id)),
    ]);
    const itemView = (i: (typeof items)[number]) => ({
      productName: i.productName,
      variantName: i.variantName,
      image: i.image,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      lineTotal: i.unitPrice * i.quantity,
      personalisation: i.personalisation ?? null,
    });
    fullView = {
      customerName: order.customerName,
      items: items.filter((i) => i.giftBoxLineId === null).map(itemView),
      boxes: boxRows.map((b) => ({
        boxName: b.boxName,
        wrapName: b.wrapName,
        boxPrice: b.boxPrice + b.wrapPrice,
        saving: b.bundleSaving,
        noteTo: b.noteTo,
        noteFrom: b.noteFrom,
        noteMessage: b.noteMessage,
        hidePrices: b.hidePrices,
        items: items.filter((i) => i.giftBoxLineId === b.id).map(itemView),
      })),
      subtotal: order.subtotal,
      couponCode: order.couponCode,
      couponDiscount: order.couponDiscount,
      shippingFee: order.shippingFee,
      giftWrapFee: order.giftWrapFee,
      giftNote: order.giftNote,
      prepaidDiscount: order.prepaidDiscount,
      codFee: order.codFee,
      shippingAddress: order.shippingAddress,
    };
  }
  return {
    number: order.number,
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    createdAt: order.createdAt.toISOString(),
    expiresAt: order.expiresAt?.toISOString() ?? null,
    timeline,
    courier: order.courier,
    awb: order.awb,
    total: order.total,
    full: fullView,
  };
}

/** Pending online orders whose window is still open (POST /orders/:number/pay). */
export function isPayable(order: OrderRow, now: Date): boolean {
  return (
    order.status === 'pending_payment' &&
    order.paymentMethod === 'online' &&
    (order.expiresAt === null || order.expiresAt > now)
  );
}

// Used by the test hooks now and the admin order actions in Phase 7.
export { addEvent, restock };
