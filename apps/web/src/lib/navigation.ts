/**
 * Navigation from the canvas (Home.html header, mega menu, footer). Only routes in the
 * section 3 sitemap are linked; out-of-scope items on the canvas (faq, blush points) are omitted.
 * Links to pages a later phase builds are filtered out by `liveLinks` until they exist.
 */
import { storeConfig } from './config';
import { liveLinks } from './routes';

export interface NavLink {
  label: string;
  href: string;
  /** Rendered in rose to stand out (the "under ₹499" link). */
  accent?: boolean;
}

export interface NavColumn {
  title: string;
  links: NavLink[];
}

export const mainNav: NavLink[] = liveLinks([
  { label: 'shop', href: '/shop' },
  { label: 'new in', href: '/shop?sort=newest' },
  { label: 'gifting studio', href: '/gifting' },
  { label: 'hampers & bouquets', href: '/shop/hampers' },
  { label: 'under ₹499', href: '/collections/under-499', accent: true },
]);

export const megaMenuColumns: NavColumn[] = [
  {
    title: 'jewellery',
    links: [
      { label: 'earrings', href: '/shop/jewellery?style=earrings' },
      { label: 'necklaces', href: '/shop/jewellery?style=necklaces' },
      { label: 'bracelets', href: '/shop/jewellery?style=bracelets' },
      { label: 'jhumkis', href: '/shop/jewellery?style=jhumkis' },
    ],
  },
  {
    title: 'bags & watches',
    links: [
      { label: 'shoulder bags', href: '/shop/handbags?style=shoulder%20bags' },
      { label: 'crochet bags', href: '/shop/handbags?style=crochet' },
      { label: 'mini bags', href: '/shop/handbags?style=mini' },
      { label: 'watches', href: '/shop/watches' },
      { label: 'bag charms', href: '/shop/bag-charms' },
    ],
  },
  {
    title: 'little things',
    links: [
      { label: 'tumblers', href: '/shop/tumblers' },
      { label: 'claw clips', href: '/shop/hair?style=claw%20clips' },
      { label: 'scrunchies & bows', href: '/shop/hair?style=scrunchies&style=bows' },
      { label: 'lip & cheek', href: '/shop/beauty' },
      { label: 'keychains', href: '/shop/bag-charms?style=keychains' },
    ],
  },
  {
    title: 'shop by price',
    links: [
      { label: 'under ₹299', href: '/shop?max=29900' },
      { label: 'under ₹499', href: '/shop?max=49900' },
      { label: 'under ₹999', href: '/shop?max=99900' },
      { label: 'shop all →', href: '/shop' },
    ],
  },
];

export const mobileMenu: NavLink[] = liveLinks([
  { label: 'new in', href: '/shop?sort=newest' },
  { label: 'jewellery', href: '/shop/jewellery' },
  { label: 'handbags', href: '/shop/handbags' },
  { label: 'watches', href: '/shop/watches' },
  { label: 'tumblers', href: '/shop/tumblers' },
  { label: 'bag charms', href: '/shop/bag-charms' },
  { label: 'hampers & bouquets', href: '/shop/hampers' },
  { label: 'gifting studio', href: '/gifting' },
  { label: 'under ₹499', href: '/collections/under-499' },
]);

const allFooterColumns: NavColumn[] = [
  {
    title: 'shop',
    links: [
      { label: 'new in', href: '/shop?sort=newest' },
      { label: 'jewellery', href: '/shop/jewellery' },
      { label: 'handbags', href: '/shop/handbags' },
      { label: 'watches', href: '/shop/watches' },
      { label: 'tumblers', href: '/shop/tumblers' },
      { label: 'bag charms', href: '/shop/bag-charms' },
    ],
  },
  {
    title: 'gifting',
    links: [
      { label: 'build a box', href: '/gifting/build' },
      { label: 'hampers', href: '/shop/hampers' },
      { label: 'bouquets', href: '/shop/hampers?style=bouquets' },
      { label: 'gift finder', href: '/gifting/finder' },
      { label: 'customisation', href: '/shop?style=personalised' },
    ],
  },
  {
    title: 'help',
    links: [
      { label: 'track order', href: '/track' },
      { label: 'shipping', href: '/policies/shipping' },
      { label: 'returns', href: '/policies/returns' },
      { label: 'cash on delivery', href: '/policies/cod' },
      { label: 'contact', href: '/contact' },
    ],
  },
  {
    title: 'about',
    links: [
      { label: 'our story', href: '/about' },
      // Shown once the owner adds the store address (it would otherwise lead nowhere useful).
      ...(storeConfig.store.address ? [{ label: 'visit the store', href: '/contact' }] : []),
      { label: 'privacy', href: '/policies/privacy' },
      { label: 'terms', href: '/policies/terms' },
    ],
  },
];

export const footerColumns: NavColumn[] = allFooterColumns.map((c) => ({
  ...c,
  links: liveLinks(c.links),
}));

export const trendingSearches = [
  'name tumbler',
  'pearl huggies',
  'claw clips',
  'teddy hamper',
  'bag charm',
  'under ₹499',
];
