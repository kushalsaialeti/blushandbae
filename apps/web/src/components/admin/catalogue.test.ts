import type { AdminCategory, BulkResult } from '@bb/shared';
import { describe, expect, it } from 'vitest';
import { refreshAreasFor } from '@/lib/storefront-refresh';
import { parentChoices } from './CategoriesAdmin';
import { isoFromIst, istInput, tagsFromText, windowLabel } from './CollectionsAdmin';
import { productListQuery } from './ProductsAdmin';
import { bulkSummary } from './products/BulkBar';
import { moveItem } from './SortableList';

const cat = (id: string, parentId: string | null = null): AdminCategory => ({
  id,
  name: id,
  slug: id,
  sort: 0,
  isVisible: true,
  heroImage: null,
  parentId,
  icon: null,
  description: '',
  productCount: 0,
});

describe('ordering', () => {
  it('moves one item and leaves the rest in order', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveItem(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
  });
});

describe('categories', () => {
  it('offers only top-level categories as parents, and none to a parent', () => {
    const all = [cat('hair'), cat('clips', 'hair'), cat('ears')];
    expect(parentChoices(all, null).map((c) => c.id)).toEqual(['hair', 'ears']);
    expect(parentChoices(all, 'ears').map((c) => c.id)).toEqual(['hair']);
    expect(parentChoices(all, 'hair')).toEqual([]);
  });
});

describe('collection dates', () => {
  it('reads and writes India time', () => {
    expect(istInput('2026-12-10T18:30:00.000Z')).toBe('2026-12-11T00:00');
    expect(isoFromIst('2026-12-11T00:00')).toBe('2026-12-11T00:00:00+05:30');
    expect(isoFromIst('')).toBeNull();
    expect(istInput(null)).toBe('');
    expect(windowLabel({ startsAt: null, endsAt: null })).toBe('');
    expect(windowLabel({ startsAt: '2026-12-11T00:00:00+05:30', endsAt: null })).toMatch(
      /^from 11 Dec 2026/,
    );
  });

  it('splits tags', () => {
    expect(tagsFromText(' Sale, gift ,sale,, ')).toEqual(['sale', 'gift']);
  });
});

describe('products list', () => {
  it('keeps only filters the list understands', () => {
    const q = productListQuery(
      new URLSearchParams('stock=out&sort=price_desc&status=nope&minPrice=12x&tag=Bow&evil=1'),
    );
    expect(Object.fromEntries(q)).toEqual({
      page: '1',
      limit: '25',
      stock: 'out',
      sort: 'price_desc',
      tag: 'bow',
    });
  });

  it('summarises a bulk preview', () => {
    const r: BulkResult = {
      applied: false,
      outcomes: [
        { id: '1', name: 'a', result: 'change' },
        { id: '2', name: 'b', result: 'change' },
        { id: '3', name: 'c', result: 'same' },
        { id: '4', name: 'd', result: 'refused', reason: 'no' },
      ],
    };
    expect(bulkSummary(r)).toBe('2 will change, 1 already is, 1 can’t.');
  });

  it('refreshes the shop after real changes only', () => {
    expect(refreshAreasFor('POST', '/admin/products/bulk')).toEqual(['catalog']);
    expect(refreshAreasFor('PATCH', '/admin/products/abc/quick')).toEqual(['catalog']);
    expect(refreshAreasFor('PUT', '/admin/categories/order')).toEqual(['catalog']);
    expect(refreshAreasFor('POST', '/admin/products/abc/duplicate')).toEqual([]);
    expect(refreshAreasFor('POST', '/admin/collections/preview')).toEqual([]);
  });
});
