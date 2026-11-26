import { NEW_CUSTOMER, type CodCustomerProfile } from '@bb/shared';
import { and, eq, inArray, or, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client';
import { orders, users } from '../db/schema';

export interface Shopper {
  userId?: string | null;
  phone?: string | null;
  email?: string | null;
}

/**
 * The shopper's orders: by account, phone or email, so a guest can't look new by changing one
 * of them. (COD history for section 11.2 and the coupon rules.)
 */
export function ownerOf(who: Shopper): SQL | undefined {
  const matchers: SQL[] = [];
  if (who.userId) matchers.push(eq(orders.userId, who.userId));
  if (who.phone) matchers.push(eq(orders.phone, who.phone));
  if (who.email) matchers.push(eq(orders.email, who.email));
  return matchers.length === 1 ? matchers[0] : or(...matchers);
}

export const hasShopper = (who: Shopper) =>
  [who.userId, who.phone, who.email].some((v) => Boolean(v));

/**
 * True when the shopper (by account, phone or email) has an earlier confirmed, non-cancelled
 * order: the coupon "first order" rule. Unpaid and cancelled orders don't count.
 */
export async function hasPlacedOrder(db: Db, who: Shopper): Promise<boolean> {
  if (!hasShopper(who)) return false;
  const [row] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        ownerOf(who),
        inArray(orders.status, ['confirmed', 'packed', 'shipped', 'delivered', 'rto']),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export async function getCodProfile(
  db: Db,
  who: { userId?: string | null; phone?: string | null },
): Promise<CodCustomerProfile> {
  if (!who.userId && !who.phone) return NEW_CUSTOMER;

  let codBlocked = false;
  if (who.userId) {
    const [u] = await db
      .select({ codBlocked: users.codBlocked })
      .from(users)
      .where(eq(users.id, who.userId))
      .limit(1);
    codBlocked = u?.codBlocked ?? false;
  }

  const owner = ownerOf(who);

  const [rto] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(owner, eq(orders.status, 'rto')))
    .limit(1);
  const [delivered] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(owner, eq(orders.status, 'delivered')))
    .limit(1);

  return { codBlocked, hasRtoHistory: Boolean(rto), hasDeliveredOrder: Boolean(delivered) };
}
