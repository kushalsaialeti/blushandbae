/**
 * Policy pages (/policies/[slug]). The owner's text comes from config.ts. Shipping and COD also
 * list the rules checkout actually applies, built from the live checkout settings, so those two
 * pages are always accurate and always exist. A policy with neither has no page (rule 8: the
 * site never shows a guessed policy).
 */
import { formatINR, type StorefrontSettings } from '@bb/shared';
import { POLICY_SLUGS, type PolicySlug, storeConfig, type StoreConfig } from './config';

export interface PolicyMeta {
  /** Plain name for links and the page title. */
  label: string;
  /** Heading: plain words, then the one script word. */
  before: string;
  script: string;
}

export const POLICY_META: Record<PolicySlug, PolicyMeta> = {
  shipping: { label: 'shipping', before: 'shipping &', script: 'delivery' },
  returns: { label: 'returns', before: 'returns', script: 'policy' },
  cod: { label: 'cash on delivery', before: 'cash on', script: 'delivery' },
  privacy: { label: 'privacy', before: 'your', script: 'privacy' },
  terms: { label: 'terms', before: 'terms of', script: 'use' },
};

/** Policies whose rules come from checkout settings, so they always have content. */
const SETTINGS_BACKED: readonly PolicySlug[] = ['shipping', 'cod'];

export function isPolicySlug(slug: string): slug is PolicySlug {
  return (POLICY_SLUGS as readonly string[]).includes(slug);
}

export function isPolicyPublished(slug: PolicySlug, config: StoreConfig = storeConfig): boolean {
  return SETTINGS_BACKED.includes(slug) || config.policies[slug] !== null;
}

export function publishedPolicies(config: StoreConfig = storeConfig): PolicySlug[] {
  return POLICY_SLUGS.filter((s) => isPolicyPublished(s, config));
}

/** The rules checkout applies today, in plain sentences. Empty for owner-text-only policies. */
export function policyFacts(slug: PolicySlug, s: StorefrontSettings): string[] {
  if (slug === 'shipping') return shippingFacts(s);
  if (slug === 'cod') return codFacts(s);
  return [];
}

function shippingFacts(s: StorefrontSettings): string[] {
  const facts: string[] = [];
  if (s.shippingFee === 0 || s.freeShippingThreshold === 0) {
    facts.push('Shipping is free on every order.');
  } else {
    facts.push(
      `Shipping is free on orders of ${formatINR(s.freeShippingThreshold)} or more, counted after any coupon. Below that, shipping is ${formatINR(s.shippingFee)}.`,
    );
  }
  facts.push('Enter your pincode on any product page to see the delivery estimate for your area.');
  return facts;
}

function codFacts(s: StorefrontSettings): string[] {
  const facts: string[] = [];
  if (!s.codEnabled) {
    facts.push('Cash on delivery is switched off right now. You can pay online instead.');
  } else {
    facts.push(
      `Cash on delivery is available when the amount to collect is between ${formatINR(s.codMinOrder)} and ${formatINR(s.codMaxOrder)}.`,
    );
    if (s.codFee > 0) facts.push(`A cash-on-delivery fee of ${formatINR(s.codFee)} is added.`);
    if (s.codPincodesLimited) {
      facts.push(
        'Cash on delivery isn’t available on every pincode. Check yours on any product page.',
      );
    }
    if (!s.codFirstOrderAllowed) {
      facts.push(
        'Your first order needs to be paid online. Cash on delivery opens up once an order has been delivered to you.',
      );
    }
    if (s.codBlockAfterRto) {
      facts.push(
        'If a cash-on-delivery order is refused or comes back undelivered, later orders need to be paid online.',
      );
    }
  }
  if (s.onlinePaymentsEnabled && s.prepaidDiscount > 0) {
    facts.push(`Paying online with UPI, cards or wallets saves ${formatINR(s.prepaidDiscount)}.`);
  }
  return facts;
}
