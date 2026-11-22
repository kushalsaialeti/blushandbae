import { rupees } from '@bb/shared';
import type { ProductCardData } from '@/components/product/ProductCard';
import type { SearchSuggestions, SuggestFn } from '@/lib/search';

/** Sample products from the Home.html demo script, for the styleguide only. */
export const demoProducts: ProductCardData[] = [
  {
    id: 'p1',
    slug: 'pearl-drop-huggie-hoops',
    name: 'Pearl Drop Huggie Hoops',
    price: rupees(649),
    mrp: rupees(899),
    badge: 'new',
    images: [],
    rating: { average: 4.9, count: 312 },
    stockLeft: 3,
    swatches: [
      { name: 'gold', hex: '#C9A96E' },
      { name: 'silver', hex: '#D9D4CC' },
    ],
  },
  {
    id: 'p2',
    slug: 'satin-bow-claw-clips',
    name: 'Satin Bow Claw Clips, Set of 3',
    price: rupees(399),
    mrp: rupees(399),
    badge: 'bestseller',
    images: [],
    rating: { average: 4.8, count: 841 },
    stockLeft: 40,
    swatches: [
      { name: 'petal', hex: '#FAD9D6' },
      { name: 'cocoa', hex: '#4A2E24' },
      { name: 'ivory', hex: '#FFF6F4' },
    ],
  },
  {
    id: 'p3',
    slug: 'daisy-crochet-shoulder-bag',
    name: 'Daisy Crochet Shoulder Bag',
    price: rupees(1299),
    mrp: rupees(1699),
    images: [],
    rating: { average: 4.7, count: 156 },
    stockLeft: 6,
    swatches: [
      { name: 'cream', hex: '#FFF0E0' },
      { name: 'pink', hex: '#FAD9D6' },
      { name: 'sky', hex: '#B5D3E8' },
    ],
  },
  {
    id: 'p4',
    slug: 'rose-gold-petite-mesh-watch',
    name: 'Rose Gold Petite Mesh Watch',
    price: rupees(1899),
    mrp: rupees(2499),
    badge: 'gift pick',
    images: [],
    rating: { average: 4.8, count: 204 },
    stockLeft: 2,
  },
  {
    id: 'p5',
    slug: 'bunny-plush-bag-charm',
    name: 'Bunny Plush Bag Charm',
    price: rupees(349),
    mrp: rupees(349),
    badge: 'new',
    images: [],
    rating: { average: 4.9, count: 98 },
    stockLeft: 22,
  },
  {
    id: 'p6',
    slug: 'personalised-name-tumbler-600ml',
    name: 'Personalised Name Tumbler, 600 ml',
    price: rupees(799),
    mrp: rupees(999),
    badge: 'customise',
    images: [],
    rating: { average: 4.9, count: 433 },
    stockLeft: 30,
  },
  {
    id: 'p7',
    slug: 'heart-locket-bracelet',
    name: 'Heart Locket Bracelet',
    price: rupees(499),
    mrp: rupees(699),
    images: [],
    rating: { average: 4.8, count: 276 },
    stockLeft: 4,
  },
  {
    id: 'p8',
    slug: 'teddy-chocolate-hamper',
    name: 'Teddy & Chocolate Hamper',
    price: rupees(1499),
    mrp: rupees(1499),
    badge: 'gift pick',
    images: [],
    rating: { average: 4.9, count: 189 },
    stockLeft: 0,
  },
];

export const demoCategories = [
  { slug: 'jewellery', name: 'jewellery' },
  { slug: 'handbags', name: 'handbags' },
  { slug: 'watches', name: 'watches' },
  { slug: 'tumblers', name: 'tumblers' },
  { slug: 'bag-charms', name: 'bag charms' },
  { slug: 'hair', name: 'hair' },
  { slug: 'hampers', name: 'hampers' },
];

/** Local stand-in for the catalogue suggest endpoint (Phase 2). */
export const demoSuggest: SuggestFn = (query, signal) =>
  new Promise<SearchSuggestions>((resolve, reject) => {
    const q = query.toLowerCase();
    const timer = setTimeout(() => {
      resolve({
        categories: demoCategories.filter((c) => c.name.includes(q)).slice(0, 3),
        products: demoProducts
          .filter((p) => p.name.toLowerCase().includes(q))
          .slice(0, 5)
          .map((p) => ({ slug: p.slug, name: p.name, price: p.price })),
      });
    }, 120);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('aborted', 'AbortError'));
    });
  });
