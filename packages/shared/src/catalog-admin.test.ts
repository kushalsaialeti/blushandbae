import { describe, expect, it } from 'vitest';
import {
  bulkActionSchema,
  collectionRulesSchema,
  inWindow,
  paiseFromRupees,
  parseCsv,
  productCompleteness,
  rupeesText,
  toCsv,
} from './catalog-admin';
import { categoryFormSchema, collectionFormSchema } from './schemas';

describe('CSV', () => {
  it('round-trips quotes, commas, new lines and accents', () => {
    const rows = [
      ['sku', 'product'],
      ['A-1', 'bow, "satin"'],
      ['B-2', 'two\nlines'],
      ['C-3', 'jhumka ✨'],
    ];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
    expect(parseCsv('﻿a,b\r\n\r\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('defuses cells a spreadsheet would run as formulas', () => {
    expect(toCsv([['=SUM(A1)', '+1', '@x', 'fine']])).toBe("'=SUM(A1),'+1,'@x,fine\r\n");
  });

  it('reads and writes rupee amounts as paise', () => {
    expect(rupeesText(123450)).toBe('1234.50');
    expect(paiseFromRupees('1,234.5')).toBe(123450);
    expect(paiseFromRupees('₹ 99')).toBe(9900);
    expect(paiseFromRupees('12.345')).toBeNull();
    expect(paiseFromRupees('-5')).toBeNull();
    expect(paiseFromRupees('')).toBeNull();
  });
});

describe('completeness', () => {
  const full = {
    images: ['a', 'b'],
    describedPhotos: 2,
    description: 'x'.repeat(40),
    shortDescription: 'short',
    seoTitle: 't',
    seoDescription: 'd',
    inStockVariants: 1,
  };
  it('is 100 when every check passes, and lists what is missing', () => {
    expect(productCompleteness(full)).toEqual({ score: 100, missing: [] });
    expect(productCompleteness({ ...full, describedPhotos: 1, seoTitle: null })).toEqual({
      score: 67,
      missing: ['photoText', 'seo'],
    });
    expect(productCompleteness({ ...full, images: [], describedPhotos: 0 }).missing).toEqual([
      'photo',
      'photoText',
    ]);
  });
});

describe('collections', () => {
  it('shows a collection only inside its window', () => {
    const w = { startsAt: '2026-12-10T00:00:00Z', endsAt: '2026-12-20T00:00:00Z' };
    expect(inWindow(w, new Date('2026-12-09T23:59:59Z'))).toBe(false);
    expect(inWindow(w, new Date('2026-12-10T00:00:00Z'))).toBe(true);
    expect(inWindow(w, new Date('2026-12-20T00:00:00Z'))).toBe(false);
    expect(inWindow({ startsAt: null, endsAt: null }, new Date())).toBe(true);
  });

  it('needs at least one rule, and sensible prices and dates', () => {
    expect(collectionRulesSchema.safeParse({}).success).toBe(false);
    expect(collectionRulesSchema.safeParse({ tags: ['Sale'] }).data?.tags).toEqual(['sale']);
    expect(collectionRulesSchema.safeParse({ minPrice: 500_00, maxPrice: 100_00 }).success).toBe(
      false,
    );
    expect(
      collectionFormSchema.safeParse({ title: 'edit', slug: 'edit', kind: 'rule' }).success,
    ).toBe(false);
  });
});

describe('forms', () => {
  it('takes only known category icons', () => {
    expect(categoryFormSchema.safeParse({ name: 'hair', slug: 'hair', icon: 'gem' }).success).toBe(
      true,
    );
    expect(
      categoryFormSchema.safeParse({ name: 'hair', slug: 'hair', icon: 'skull' }).success,
    ).toBe(false);
  });

  it('asks bulk actions that need a value for one', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    expect(bulkActionSchema.safeParse({ ids: [id], action: 'add-tag' }).success).toBe(false);
    expect(
      bulkActionSchema.safeParse({ ids: [id], action: 'set-category', value: 'x' }).success,
    ).toBe(false);
    expect(bulkActionSchema.parse({ ids: [id], action: 'publish' }).dryRun).toBe(true);
  });
});
