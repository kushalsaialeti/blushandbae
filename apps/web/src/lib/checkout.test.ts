import { describe, expect, it } from 'vitest';
import { ClientApiError } from './api';
import { cartItems, orderErrorDetails, successHref } from './checkout';

describe('checkout helpers', () => {
  it('sends only variant IDs, quantities and personalisation (never prices)', () => {
    const items = cartItems([
      { key: 'a', variantId: 'v1', quantity: 2 },
      {
        key: 'b',
        variantId: 'v2',
        quantity: 1,
        personalisation: { text: 'ananya', font: 'script' },
      },
    ]);
    expect(items).toEqual([
      { variantId: 'v1', quantity: 2 },
      { variantId: 'v2', quantity: 1, personalisation: { text: 'ananya', font: 'script' } },
    ]);
    expect(JSON.stringify(items)).not.toMatch(/price|total/);
  });

  it('reads problems and the new quote from a 409, and nothing from junk', () => {
    const problems = [{ index: 0, variantId: 'v1', code: 'out_of_stock', message: 'gone' }];
    const err = new ClientApiError(409, 'bag_changed', 'gone', undefined, { problems });
    expect(orderErrorDetails(err)).toEqual({ problems, quote: null });
    expect(orderErrorDetails(new ClientApiError(409, 'x', 'y', undefined, 'junk'))).toEqual({
      problems: [],
      quote: null,
    });
  });

  it('builds the success link with the access token encoded', () => {
    expect(successHref('BB10001', 'a.b+c')).toBe('/orders/BB10001/success?t=a.b%2Bc');
  });
});
