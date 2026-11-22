import type { StorefrontSettings } from '@bb/shared';
import { and, desc, eq, gt, isNull, lte, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { coupons } from '../db/schema';
import type { SettingsService } from './settings';

/**
 * The public part of checkout settings plus the live first-order offer. Everything the
 * storefront promises (free shipping, prepaid saving, gift wrap, welcome code) comes from here,
 * so the copy always matches what checkout will charge.
 */
export async function storefrontSettings(
  db: Db,
  settings: SettingsService,
  now: Date,
): Promise<StorefrontSettings> {
  const s = await settings.getCheckout();
  const [offer] = await db
    .select({ code: coupons.code, value: coupons.value })
    .from(coupons)
    .where(
      and(
        eq(coupons.isActive, true),
        eq(coupons.firstOrderOnly, true),
        eq(coupons.type, 'flat'),
        eq(coupons.minOrder, 0),
        or(isNull(coupons.startsAt), lte(coupons.startsAt, now)),
        or(isNull(coupons.endsAt), gt(coupons.endsAt, now)),
        or(isNull(coupons.maxUses), sql`${coupons.usedCount} < ${coupons.maxUses}`),
      ),
    )
    .orderBy(desc(coupons.value))
    .limit(1);
  return {
    freeShippingThreshold: s.freeShippingThreshold,
    shippingFee: s.shippingFee,
    prepaidDiscount: s.onlinePaymentsEnabled ? s.prepaidDiscount : 0,
    giftWrapFee: s.giftWrapFee,
    codEnabled: s.codEnabled,
    codFee: s.codFee,
    codMinOrder: s.codMinOrder,
    codMaxOrder: s.codMaxOrder,
    codFirstOrderAllowed: s.codFirstOrderAllowed,
    codBlockAfterRto: s.codBlockAfterRto,
    codPincodesLimited: s.codPincodeMode !== 'all',
    onlinePaymentsEnabled: s.onlinePaymentsEnabled,
    welcomeOffer: offer ? { code: offer.code, discount: offer.value } : null,
  };
}
