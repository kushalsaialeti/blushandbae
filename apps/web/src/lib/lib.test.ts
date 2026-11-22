import { DEFAULT_CHECKOUT_SETTINGS } from '@bb/shared';
import { describe, expect, it } from 'vitest';
import { announcementMessages, announcementShort } from './announcements';
import { storeConfig, whatsappUrl } from './config';
import { footerColumns, mainNav, mobileMenu } from './navigation';
import {
  isPolicyPublished,
  isPolicySlug,
  POLICY_META,
  policyFacts,
  publishedPolicies,
} from './policies';
import { isLive, liveHref, liveLinks } from './routes';
import {
  clearRecentSearches,
  parseSuggestions,
  readRecentSearches,
  rememberSearch,
  searchHref,
} from './search';

describe('announcement messages', () => {
  it('builds the canvas copy from checkout settings', () => {
    expect(announcementMessages(DEFAULT_CHECKOUT_SETTINGS)).toEqual([
      '♡ free shipping above ₹799',
      'new drop every friday, 7 pm',
      'pay online & save ₹50',
      'custom name tumblers now live',
      'gift wrap + handwritten note ₹49',
    ]);
    expect(announcementShort(DEFAULT_CHECKOUT_SETTINGS)).toBe(
      '♡ free shipping above ₹799 · UPI saves ₹50',
    );
  });

  it('follows the settings instead of hard-coding amounts', () => {
    const msgs = announcementMessages({
      ...DEFAULT_CHECKOUT_SETTINGS,
      freeShippingThreshold: 999_00,
      prepaidDiscount: 0,
      giftWrapFee: 0,
    });
    expect(msgs).toContain('♡ free shipping above ₹999');
    expect(msgs.some((m) => m.includes('pay online'))).toBe(false);
    expect(msgs).toContain('gift wrap + handwritten note, free');
  });
});

describe('store config', () => {
  it('leaves unknown business facts null (rule 8) and hides WhatsApp until set', () => {
    expect(storeConfig.store.address).toBeNull();
    expect(storeConfig.legal.gstin).toBeNull();
    expect(whatsappUrl()).toBeNull();
    expect(whatsappUrl({ ...storeConfig, whatsappNumber: '919876543210' })).toBe(
      'https://wa.me/919876543210',
    );
  });
});

describe('navigation', () => {
  it('matches the canvas nav', () => {
    expect(mainNav.map((l) => l.label)).toEqual([
      'shop',
      'new in',
      'gifting studio',
      'hampers & bouquets',
      'under ₹499',
    ]);
    expect(mobileMenu.map((l) => l.label)).toContain('gifting studio');
  });

  it('links only to sitemap pages that exist', () => {
    const allowed = /^\/(shop|collections|policies|contact|about|track|gifting)(\/|\?|$)/;
    const links = [...mainNav, ...mobileMenu, ...footerColumns.flatMap((c) => c.links)];
    for (const link of links) {
      expect(link.href, link.label).toMatch(allowed);
      expect(isLive(link.href), link.href).toBe(true);
    }
    const labels = footerColumns.flatMap((c) => c.links.map((l) => l.label));
    expect(labels).not.toContain('faq');
    expect(labels).not.toContain('blush points');
  });
});

describe('live routes', () => {
  it('hides pages a later phase builds, including their sub-pages and query strings', () => {
    // Every sitemap page is built now; only unpublished policies stay hidden.
    expect(isLive('/policies/privacy')).toBe(storeConfig.policies.privacy !== null);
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
    expect(liveHref('/checkout')).toBe('/checkout');
    expect(liveLinks([{ href: '/policies/nope' }, { href: '/shop' }])).toEqual([{ href: '/shop' }]);
  });

  it('shows a policy only when it has content', () => {
    expect(isLive('/policies/shipping')).toBe(true);
    expect(isLive('/policies/cod')).toBe(true);
    expect(isLive('/policies/returns')).toBe(storeConfig.policies.returns !== null);
    expect(isLive('/policies/nope')).toBe(false);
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

  it('publishes shipping and COD from settings, the rest only once the owner writes them', () => {
    const none = {
      ...storeConfig,
      policies: { shipping: null, returns: null, cod: null, privacy: null, terms: null },
    };
    expect(publishedPolicies(none)).toEqual(['shipping', 'cod']);
    const withReturns = { ...none, policies: { ...none.policies, returns: ['30 days.'] } };
    expect(isPolicyPublished('returns', withReturns)).toBe(true);
    expect(
      isPolicyPublished('privacy', { ...none, policies: { ...none.policies, privacy: null } }),
    ).toBe(false);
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
