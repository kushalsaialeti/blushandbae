import { DEFAULT_CHECKOUT_SETTINGS } from '@bb/shared';
import { describe, expect, it } from 'vitest';
import { announcementMessages, announcementShort } from './announcements';
import { storeConfig, whatsappUrl } from './config';
import { footerColumns, mainNav } from './navigation';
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
  it('matches the canvas nav and links only to sitemap routes', () => {
    expect(mainNav.map((l) => l.label)).toEqual([
      'shop',
      'new in',
      'gifting studio',
      'hampers & bouquets',
      'under ₹499',
    ]);
    const allowed = /^\/(shop|collections|gifting|track|policies|contact|about)(\/|\?|$)/;
    for (const col of footerColumns) {
      for (const link of col.links) expect(link.href, link.label).toMatch(allowed);
    }
    const labels = footerColumns.flatMap((c) => c.links.map((l) => l.label));
    expect(labels).not.toContain('faq');
    expect(labels).not.toContain('blush points');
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
