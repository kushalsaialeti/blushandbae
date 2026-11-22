import { beforeEach, describe, expect, it } from 'vitest';
import { useCartStore, bagCount, lineKey } from './cart';
import { shortDate, splitScript } from './format';
import {
  activeFilterCount,
  apiProductsQuery,
  readFilters,
  shopHref,
  toggleStyle,
  withFilters,
} from './shop';

describe('shop URL model', () => {
  it('reads filters from the URL, treating ?tag= from menus as a style', () => {
    const f = readFilters({
      style: ['Huggies', 'hoops'],
      tag: 'pearl',
      tone: 'gold',
      max: '49900',
      inStock: '1',
      sort: 'price_asc',
      page: '3',
    });
    expect(f).toEqual({
      styles: ['huggies', 'hoops', 'pearl'],
      tone: 'gold',
      max: 49900,
      inStock: true,
      sort: 'price_asc',
      page: 3,
    });
  });

  it('ignores junk and caps paging', () => {
    expect(readFilters({ sort: 'cheapest', max: 'abc', page: '999' })).toMatchObject({
      sort: 'featured',
      max: null,
      page: 6,
    });
  });

  it('builds shareable URLs and resets paging when a filter changes', () => {
    const f = readFilters({ style: 'hoops', sort: 'newest', page: '2' });
    expect(shopHref('/shop/jewellery', f)).toBe('/shop/jewellery?style=hoops&sort=newest&page=2');
    const toggled = toggleStyle(f, 'studs');
    expect(toggled.styles).toEqual(['hoops', 'studs']);
    expect(toggled.page).toBe(1);
    expect(shopHref('/search', withFilters(f, { styles: [] }), { q: 'pearl' })).toBe(
      '/search?q=pearl&sort=newest',
    );
    expect(activeFilterCount(withFilters(f, { tone: 'gold', inStock: true }))).toBe(3);
  });

  it('maps styles to anyTag (OR) and the tone to tag (AND) for the API', () => {
    const f = readFilters({ style: ['huggies', 'hoops'], tone: 'pearl', max: '99900' });
    const q = new URLSearchParams(apiProductsQuery(f, { category: 'jewellery' }, 2));
    expect(q.getAll('anyTag')).toEqual(['huggies', 'hoops']);
    expect(q.getAll('tag')).toEqual(['pearl']);
    expect(q.get('category')).toBe('jewellery');
    expect(q.get('page')).toBe('2');
    expect(q.get('limit')).toBe('24');
    expect(q.get('max')).toBe('99900');
  });
});

describe('format helpers', () => {
  it('puts the script on the part after a comma, else the last word', () => {
    expect(splitScript('Personalised Name Tumbler, 600 ml')).toEqual({
      plain: 'personalised name tumbler, ',
      script: '600 ml',
    });
    expect(splitScript('Pearl Drop Huggie Hoops')).toEqual({
      plain: 'pearl drop huggie ',
      script: 'hoops',
    });
    expect(splitScript('coquette')).toEqual({ plain: '', script: 'coquette' });
  });

  it('formats delivery dates like the canvas', () => {
    expect(shortDate('2026-11-24')).toBe('tue, 24 nov');
  });
});

describe('bag store', () => {
  beforeEach(() => {
    useCartStore.getState().clear();
  });

  it('stores only variant IDs, quantities and personalisation, merging repeats', () => {
    const { add } = useCartStore.getState();
    add('v1', 2);
    add('v1', 1);
    add('v2', 1, { text: ' ananya ', font: 'script' });
    add('v2', 1, { text: 'riya', font: 'script' });
    const lines = useCartStore.getState().lines;
    expect(lines).toEqual([
      { key: 'v1', variantId: 'v1', quantity: 3, personalisation: undefined },
      {
        key: 'v2|script|ananya',
        variantId: 'v2',
        quantity: 1,
        personalisation: { text: 'ananya', font: 'script' },
      },
      {
        key: 'v2|script|riya',
        variantId: 'v2',
        quantity: 1,
        personalisation: { text: 'riya', font: 'script' },
      },
    ]);
    expect(bagCount(lines)).toBe(5);
    expect(JSON.stringify(lines)).not.toMatch(/price/);
  });

  it('clamps quantities between 1 and 10', () => {
    const { add, setQuantity } = useCartStore.getState();
    add('v1', 9);
    add('v1', 5);
    expect(useCartStore.getState().lines[0]?.quantity).toBe(10);
    setQuantity(lineKey('v1'), 0);
    expect(useCartStore.getState().lines[0]?.quantity).toBe(1);
  });

  it('removes lines and toggles gift wrap', () => {
    const { add, remove, setGiftWrap } = useCartStore.getState();
    add('v1');
    remove('v1');
    setGiftWrap(true);
    expect(useCartStore.getState()).toMatchObject({ lines: [], giftWrap: true });
  });
});
