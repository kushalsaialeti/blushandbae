import { CONTENT_SCHEMAS, DEFAULT_CONTENT } from '@bb/shared';
import { describe, expect, it } from 'vitest';
import { refreshAreasFor } from '@/lib/storefront-refresh';
import { needFor } from '../AdminShell';
import { fieldId, getPath, setPath } from './fields';

describe('content editor draft', () => {
  it('reads and writes nested paths without touching the original', () => {
    const home = DEFAULT_CONTENT.home;
    expect(getPath(home, 'hero.primary.href')).toBe('/shop?sort=newest');
    expect(getPath(home, 'aesthetics.tiles.3.script')).toBe('glam');
    expect(getPath(home, 'nope.deeper')).toBeUndefined();

    const next = setPath(home, 'aesthetics.tiles.0.plain', 'soft girl') as typeof home;
    expect(next.aesthetics.tiles[0]?.plain).toBe('soft girl');
    expect(Array.isArray(next.aesthetics.tiles)).toBe(true);
    expect(next.aesthetics.tiles).toHaveLength(4);
    expect(home.aesthetics.tiles[0]?.plain).toBe('coquette');
    // Still a valid block.
    expect(CONTENT_SCHEMAS.home.safeParse(next).success).toBe(true);
  });

  it('gives every field a stable id for focusing errors', () => {
    expect(fieldId('hero.primary.href')).toBe('content-hero-primary-href');
    expect(fieldId('aesthetics.tiles.2')).toBe('content-aesthetics-tiles-2');
  });

  it('puts the editor behind the content permission', () => {
    expect(needFor('/admin/content')).toBe('content');
    expect(needFor('/admin/content/home')).toBe('content');
  });
});

describe('storefront refresh after admin saves', () => {
  it('refreshes the area a write touched, and nothing for reads or other areas', () => {
    expect(refreshAreasFor('PUT', '/admin/content/home')).toEqual(['content']);
    expect(refreshAreasFor('POST', '/admin/content/seo/versions/x/restore')).toEqual(['content']);
    expect(refreshAreasFor('PUT', '/admin/settings/checkout')).toEqual(['settings']);
    expect(refreshAreasFor('POST', '/admin/coupons')).toEqual(['settings']);
    expect(refreshAreasFor('PUT', '/admin/products/abc')).toEqual(['catalog']);
    expect(refreshAreasFor('DELETE', '/admin/collections/abc')).toEqual(['catalog']);
    expect(refreshAreasFor('GET', '/admin/content')).toEqual([]);
    expect(refreshAreasFor('PATCH', '/admin/orders/abc/status')).toEqual([]);
    expect(refreshAreasFor('POST', '/admin/storefront-refresh')).toEqual([]);
    expect(refreshAreasFor('POST', '/checkout/quote')).toEqual([]);
  });
});
