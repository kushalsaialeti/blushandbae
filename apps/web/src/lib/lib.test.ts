import { DEFAULT_CHECKOUT_SETTINGS, DEFAULT_CONTENT, fillTokens } from '@bb/shared';
import { describe, expect, it } from 'vitest';
import { isPolicySlug, POLICY_META, policyFacts } from './policies';
import { isLive, liveHref, liveLinks } from './routes';
import {
  clearRecentSearches,
  parseSuggestions,
  readRecentSearches,
  rememberSearch,
  searchHref,
} from './search';
import {
  announcementMessages,
  announcementShort,
  publishedPolicies,
  tokenValues,
  whatsappUrl,
} from './site-content';

const C = DEFAULT_CONTENT;

describe('announcement messages', () => {
  it('builds the launch copy from the content and the checkout settings', () => {
    const msgs = announcementMessages(C.announcements, DEFAULT_CHECKOUT_SETTINGS, C.store);
    expect(msgs.map((m) => m.text)).toEqual([
      '♡ free shipping above ₹799',
      'new drop every friday, 7 pm',
      'pay online & save ₹50',
      'custom name tumblers now live',
      'gift wrap + handwritten note ₹49',
    ]);
    expect(msgs[3]?.href).toBe('/shop/tumblers');
    expect(announcementShort(C.announcements, DEFAULT_CHECKOUT_SETTINGS, C.store)).toBe(
      '♡ free shipping above ₹799 · UPI saves ₹50',
    );
  });

  it('follows the settings, hides lines whose value is off, and skips disabled messages', () => {
    const settings = {
      ...DEFAULT_CHECKOUT_SETTINGS,
      freeShippingThreshold: 999_00,
      prepaidDiscount: 0,
      giftWrapFee: 0,
    };
    const content = {
      ...C.announcements,
      messages: C.announcements.messages.map((m, i) => (i === 3 ? { ...m, enabled: false } : m)),
    };
    const msgs = announcementMessages(content, settings, { ...C.store, dropSchedule: null });
    expect(msgs.map((m) => m.text)).toEqual([
      '♡ free shipping above ₹999',
      'gift wrap + handwritten note free',
    ]);
    expect(announcementShort(content, settings, C.store)).toBe('♡ free shipping above ₹999');
  });

  it('fills placeholders, or reports a missing value', () => {
    const values = tokenValues(DEFAULT_CHECKOUT_SETTINGS, C.store);
    expect(fillTokens('new drop {dropSchedule} ♡', values)).toBe('new drop every friday, 7 pm ♡');
    expect(fillTokens('{prepaidSaving} off', { ...values, prepaidSaving: null })).toBeNull();
    expect(fillTokens('plain words', values)).toBe('plain words');
  });
});

describe('store facts', () => {
  it('start empty (rule 8) and hide WhatsApp until a number is set', () => {
    expect(C.store.storeAddress).toBeNull();
    expect(C.store.gstin).toBeNull();
    expect(whatsappUrl(C.store)).toBeNull();
    expect(whatsappUrl({ ...C.store, whatsappNumber: '919876543210' })).toBe(
      'https://wa.me/919876543210',
    );
  });
});

describe('navigation', () => {
  it('matches the canvas nav', () => {
    expect(C.navigation.main.map((l) => l.label)).toEqual([
      'shop',
      'new in',
      'gifting studio',
      'hampers & bouquets',
      'under ₹499',
    ]);
    expect(C.navigation.mobile.map((l) => l.label)).toContain('gifting studio');
  });

  it('links only to sitemap pages that exist', () => {
    const allowed = /^\/(shop|collections|policies|contact|about|track|gifting)(\/|\?|$)/;
    const published = publishedPolicies(C.pages);
    const links = [
      ...C.navigation.main,
      ...C.navigation.mobile,
      ...C.navigation.footer.flatMap((c) => liveLinks(c.links, published)),
    ];
    for (const link of links) {
      expect(link.href, link.label).toMatch(allowed);
      expect(isLive(link.href, published), link.href).toBe(true);
    }
    const labels = C.navigation.footer.flatMap((c) => c.links.map((l) => l.label));
    expect(labels).not.toContain('faq');
    expect(labels).not.toContain('blush points');
  });
});

describe('live routes', () => {
  it('treats every built page as live and policies only once published', () => {
    for (const href of [
      '/',
      '/shop?sort=newest',
      '/wishlist',
      '/about',
      '/contact',
      '/giftingx',
      '/bag',
      '/checkout',
      '/track?number=BB10001',
      '/gifting',
      '/gifting/build?x=1',
      '/gifting/finder',
      '/account',
      '/account/orders?page=2',
    ]) {
      expect(isLive(href), href).toBe(true);
    }
    expect(liveHref('/account')).toBe('/account');
    expect(liveHref('/policies/returns')).toBeNull();
    expect(liveHref('/policies/returns', ['returns'])).toBe('/policies/returns');
    expect(liveLinks([{ href: '/policies/nope' }, { href: '/shop' }], ['shipping'])).toEqual([
      { href: '/shop' },
    ]);
  });
});

describe('policies', () => {
  const settings = {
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
    welcomeOffer: null,
  };

  it('publishes shipping and COD from settings, the rest once written and switched on', () => {
    expect(publishedPolicies(C.pages)).toEqual(['shipping', 'cod']);
    const policies = structuredClone(C.pages.policies);
    policies.returns = { published: true, paragraphs: ['30 days.'] };
    policies.privacy = { published: true, paragraphs: [] }; // nothing written yet: no page
    policies.shipping.published = false; // the owner can hide one
    expect(publishedPolicies({ ...C.pages, policies })).toEqual(['returns', 'cod']);
    expect(isPolicySlug('shipping')).toBe(true);
    expect(isPolicySlug('faq')).toBe(false);
    expect(POLICY_META.cod.label).toBe('cash on delivery');
  });

  it('states the shipping rules from the settings', () => {
    expect(policyFacts('shipping', settings)[0]).toBe(
      'Shipping is free on orders of ₹799 or more, counted after any coupon. Below that, shipping is ₹79.',
    );
    expect(policyFacts('shipping', { ...settings, shippingFee: 0 })[0]).toBe(
      'Shipping is free on every order.',
    );
  });

  it('states every COD rule that is switched on', () => {
    expect(policyFacts('cod', settings)).toEqual([
      'Cash on delivery is available when the amount to collect is between ₹299 and ₹3,000.',
      'A cash-on-delivery fee of ₹39 is added.',
      'If a cash-on-delivery order is refused or comes back undelivered, later orders need to be paid online.',
      'Paying online with UPI, cards or wallets saves ₹50.',
    ]);
    const strict = policyFacts('cod', {
      ...settings,
      codPincodesLimited: true,
      codFirstOrderAllowed: false,
      codBlockAfterRto: false,
      prepaidDiscount: 0,
    });
    expect(strict.some((f) => f.includes('every pincode'))).toBe(true);
    expect(strict.some((f) => f.includes('first order'))).toBe(true);
    expect(strict.some((f) => f.includes('refused'))).toBe(false);
    expect(strict.some((f) => f.includes('saves'))).toBe(false);
    expect(policyFacts('cod', { ...settings, codEnabled: false })[0]).toBe(
      'Cash on delivery is switched off right now. You can pay online instead.',
    );
    expect(policyFacts('privacy', settings)).toEqual([]);
  });
});

describe('search helpers', () => {
  it('narrows untrusted suggestion payloads', () => {
    expect(parseSuggestions(null)).toEqual({ products: [], categories: [] });
    expect(
      parseSuggestions({
        products: [{ slug: 'a', name: 'A', price: 100 }, { slug: 1 }, 'x'],
        categories: [{ slug: 'hair', name: 'hair' }, { name: 'no slug' }],
      }),
    ).toEqual({
      products: [{ slug: 'a', name: 'A', price: 100, image: null }],
      categories: [{ slug: 'hair', name: 'hair' }],
    });
  });

  it('remembers up to 6 recent searches, newest first, without duplicates', () => {
    for (const q of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) rememberSearch(q);
    expect(readRecentSearches()).toEqual(['g', 'f', 'e', 'd', 'c', 'b']);
    rememberSearch('D');
    expect(readRecentSearches()).toEqual(['D', 'g', 'f', 'e', 'c', 'b']);
    clearRecentSearches();
    expect(readRecentSearches()).toEqual([]);
  });

  it('survives corrupt storage', () => {
    window.localStorage.setItem('bb:recent-searches', '{not json');
    expect(readRecentSearches()).toEqual([]);
  });

  it('builds search URLs', () => {
    expect(searchHref(' name tumbler ')).toBe('/search?q=name%20tumbler');
  });
});
