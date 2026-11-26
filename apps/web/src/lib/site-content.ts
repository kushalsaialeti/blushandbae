/**
 * Website content (edited in the admin) turned into what the storefront shows. Pure functions,
 * used by Server Components and the client content context alike.
 */
import {
  POLICY_SLUGS,
  fillTokens,
  formatINR,
  type AnnouncementsContent,
  type PagesContent,
  type PolicySlug,
  type StoreContent,
  type StorefrontSettings,
  type TokenValues,
} from '@bb/shared';

/** Policies whose rules come from checkout settings, so they always have something to say. */
export const SETTINGS_BACKED: readonly PolicySlug[] = ['shipping', 'cod'];

/** Published policies with something to show (owner text, or the live checkout rules). */
export function publishedPolicies(pages: PagesContent): PolicySlug[] {
  return POLICY_SLUGS.filter((s) => {
    const p = pages.policies[s];
    return p.published && (SETTINGS_BACKED.includes(s) || p.paragraphs.length > 0);
  });
}

export function whatsappUrl(store: StoreContent): string | null {
  return store.whatsappNumber ? `https://wa.me/${store.whatsappNumber}` : null;
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

type TokenSettings = Pick<
  StorefrontSettings,
  | 'freeShippingThreshold'
  | 'shippingFee'
  | 'prepaidDiscount'
  | 'giftWrapFee'
  | 'onlinePaymentsEnabled'
>;

/** Values for the {placeholders} in content; null hides the line that uses it. */
export function tokenValues(settings: TokenSettings, store: StoreContent): TokenValues {
  const freeForAll = settings.freeShippingThreshold === 0 || settings.shippingFee === 0;
  return {
    freeShipping: freeForAll ? null : formatINR(settings.freeShippingThreshold),
    prepaidSaving:
      settings.onlinePaymentsEnabled && settings.prepaidDiscount > 0
        ? formatINR(settings.prepaidDiscount)
        : null,
    giftWrap: settings.giftWrapFee > 0 ? formatINR(settings.giftWrapFee) : 'free',
    dropSchedule: store.dropSchedule,
  };
}

export interface Announcement {
  text: string;
  href: string | null;
}

/** The enabled messages with their amounts filled in (section 5.1). */
export function announcementMessages(
  content: AnnouncementsContent,
  settings: TokenSettings,
  store: StoreContent,
): Announcement[] {
  const values = tokenValues(settings, store);
  return content.messages.flatMap((m) => {
    if (!m.enabled) return [];
    const text = fillTokens(m.text, values);
    return text ? [{ text, href: m.href }] : [];
  });
}

/**
 * The single mobile line. Parts are separated by " · "; a part whose placeholder has no value is
 * dropped rather than hiding the whole line.
 */
export function announcementShort(
  content: AnnouncementsContent,
  settings: TokenSettings,
  store: StoreContent,
): string {
  const values = tokenValues(settings, store);
  return content.short
    .split(' · ')
    .map((part) => fillTokens(part, values))
    .filter((p): p is string => Boolean(p))
    .join(' · ');
}
