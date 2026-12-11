import { productFormSchema } from '@bb/shared';
import { describe, expect, it } from 'vitest';
import { zodErrors } from './forms';
import { collapseListErrors, productErrorItems, quickEditErrorItems } from './product-errors';

const variant = {
  name: 'gold',
  sku: 'BB-RING-1',
  price: 49_900,
  mrp: 59_900,
  stock: 3,
  swatchHex: null,
  isActive: true,
  sort: 0,
};

const product = {
  name: 'pearl ring',
  slug: 'pearl-ring',
  categoryId: '00000000-0000-4000-8000-000000000001',
  relations: { related: [], complete_set: [] },
  variants: [variant],
};

describe('product form error list', () => {
  it('collapses list item errors onto the list field', () => {
    expect(
      collapseListErrors({
        'tags.3': 'Keep each tag under 40 characters.',
        'images.0': 'Bad link',
      }),
    ).toEqual({ tags: 'Keep each tag under 40 characters.', images: 'Bad link' });
  });

  it('names every problem, in form order, with a field to jump to', () => {
    const parsed = productFormSchema.safeParse({
      ...product,
      slug: 'Pearl Ring',
      personalisation: { label: '', maxLength: 12, fonts: [] },
      tags: ['x'.repeat(41)],
      variants: [variant, { ...variant, sku: 'BB-RING-2', price: 70_000 }],
    });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const items = productErrorItems(collapseListErrors(zodErrors(parsed.error)), {
      variantKeys: ['a', 'b'],
      specKeys: [],
    });
    expect(items.map((i) => [i.label, i.target])).toEqual([
      ['slug (web address)', 'p-slug'],
      ['tags', 'p-tags'],
      ['personalisation · field label', 'pz-label'],
      ['personalisation · fonts', 'pz-fonts'],
      ['option 2 · MRP', 'v-mrp-b'],
    ]);
    expect(items.find((i) => i.key === 'variants.1.mrp')?.message).toBe(
      'MRP must be at or above the price.',
    );
    expect(items.every((i) => !i.message.startsWith('Too'))).toBe(true);
  });

  it('still lists errors the form has no field for', () => {
    expect(productErrorItems({ weird: 'Nope.' }, { variantKeys: [], specKeys: [] })).toEqual([
      { key: 'weird', label: 'weird', message: 'Nope.', target: null },
    ]);
  });

  it('labels quick edit errors by option name', () => {
    const items = quickEditErrorItems({ 'variants.0.mrp': 'MRP must be at or above the price.' }, [
      { id: 'v1', name: 'gold' },
    ]);
    expect(items).toEqual([
      {
        key: 'variants.0.mrp',
        label: 'gold · MRP',
        message: 'MRP must be at or above the price.',
        target: 'q-mrp-v1',
      },
    ]);
  });
});
