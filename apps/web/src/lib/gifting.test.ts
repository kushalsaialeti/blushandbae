import type { GiftingConfig } from '@bb/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCartStore } from './cart';
import { cartBoxes } from './checkout';
import { useGiftBoxStore } from './giftbox';
import { boxMeta, describeBox } from './gifting';

const config: GiftingConfig = {
  boxes: [{ id: 'classic', name: 'classic box', capacity: 6, price: 199_00, image: null }],
  wraps: [{ id: 'rose', name: 'deep rose', hex: '#B67477', price: 0 }],
  tiers: [
    { minItems: 4, percent: 8 },
    { minItems: 6, percent: 12 },
  ],
  items: Array.from({ length: 6 }, (_, i) => ({
    variantId: `v${i}`,
    productId: `p${i}`,
    slug: `item-${i}`,
    name: `item ${i}`,
    variantName: 'default',
    price: 100_00,
    image: null,
    category: 'treats',
    stock: 5,
  })),
};

describe('gift box draft', () => {
  beforeEach(() => {
    useGiftBoxStore.getState().reset();
  });

  it('never holds more items than the box, and trims when the box shrinks', () => {
    const s = useGiftBoxStore.getState();
    s.chooseBox('classic', 3);
    for (const id of ['a', 'b', 'c', 'd']) useGiftBoxStore.getState().toggleItem(id, 3);
    expect(useGiftBoxStore.getState().itemVariantIds).toEqual(['a', 'b', 'c']);
    useGiftBoxStore.getState().toggleItem('b', 3);
    expect(useGiftBoxStore.getState().itemVariantIds).toEqual(['a', 'c']);
    useGiftBoxStore.getState().chooseBox('mini', 1);
    expect(useGiftBoxStore.getState().itemVariantIds).toEqual(['a']);
  });

  it('caps the note at 160 characters and names at 40', () => {
    useGiftBoxStore.getState().setNote({ noteMessage: 'x'.repeat(200), noteTo: 'y'.repeat(50) });
    expect(useGiftBoxStore.getState().noteMessage).toHaveLength(160);
    expect(useGiftBoxStore.getState().noteTo).toHaveLength(40);
  });

  it('prefills from the gift finder at step 2', () => {
    useGiftBoxStore.getState().prefill('mini', ['v1', 'v2']);
    expect(useGiftBoxStore.getState()).toMatchObject({
      boxId: 'mini',
      step: 2,
      itemVariantIds: ['v1', 'v2'],
    });
  });
});

describe('a box in the bag', () => {
  it('is one line, priced for display with the tier saving, and sent without its key', () => {
    useCartStore.getState().clear();
    useCartStore.getState().addBox({
      boxId: 'classic',
      wrapId: 'rose',
      itemVariantIds: ['v0', 'v1', 'v2', 'v3', 'v4', 'v5'],
      noteTo: 'riya',
      noteFrom: 'meher',
      noteMessage: 'happy 21st',
      hidePrices: true,
    });
    const [box] = useCartStore.getState().boxes;
    if (!box) throw new Error('no box');
    const d = describeBox(box, config);
    // ₹199 + 6 × ₹100 − 12% of ₹600.
    expect(d?.price.total).toBe(199_00 + 600_00 - 72_00);
    expect(d ? boxMeta(box, d) : '').toBe('6 items · deep rose ribbon · note for riya');
    expect(cartBoxes([box])[0]).not.toHaveProperty('key');
    useCartStore.getState().remove(box.key);
    expect(useCartStore.getState().boxes).toEqual([]);
  });
});
