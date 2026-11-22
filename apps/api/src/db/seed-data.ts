/**
 * Sample catalogue for development, taken from the canvas demo data. Prices are realistic INR
 * amounts in paise. The owner replaces names, copy, stock and photos from the admin (Phase 7).
 *
 * Deliberately NOT seeded: ratings and reviews (no invented social proof) and photos (the
 * storefront shows the brand placeholder until real images are uploaded).
 */
import { rupees, type PersonalisationConfig } from '@bb/shared';

export interface SeedCategory {
  slug: string;
  name: string;
}

export const seedCategories: SeedCategory[] = [
  { slug: 'jewellery', name: 'jewellery' },
  { slug: 'handbags', name: 'handbags' },
  { slug: 'watches', name: 'watches' },
  { slug: 'tumblers', name: 'tumblers' },
  { slug: 'bag-charms', name: 'bag charms' },
  { slug: 'hair', name: 'hair' },
  { slug: 'beauty', name: 'beauty' },
  { slug: 'hampers', name: 'hampers' },
];

export interface SeedVariant {
  sku: string;
  name: string;
  price: number;
  mrp: number;
  stock: number;
  swatchHex?: string;
}

export interface SeedProduct {
  slug: string;
  name: string;
  category: string;
  description: string;
  details: string;
  tags: string[];
  isNew?: boolean;
  isFeatured?: boolean;
  /** Gift item category for the box builder (jewellery, tumblers, charms, hair, self-care, treats). */
  giftItem?: string;
  personalisation?: PersonalisationConfig;
  variants: SeedVariant[];
  /** For ready-made bundles (shown in the Gifting Studio). */
  bundle?: { occasions: string[]; inside: string };
}

const one = (sku: string, price: number, mrp: number, stock: number): SeedVariant[] => [
  { sku, name: 'default', price: rupees(price), mrp: rupees(mrp), stock },
];

const CARE_JEWELLERY =
  'Keep away from water, perfume and sweat. Store in the pouch it comes in. Wipe gently with a soft cloth.';

export const seedProducts: SeedProduct[] = [
  // ---------- jewellery ----------
  {
    slug: 'pearl-drop-huggie-hoops',
    name: 'Pearl Drop Huggie Hoops',
    category: 'jewellery',
    description:
      'Small hinged huggies with a single freshwater-look pearl drop. Easy everyday sparkle.',
    details: CARE_JEWELLERY,
    tags: ['earrings', 'huggies', 'pearl', 'coquette', 'gold'],
    isNew: true,
    giftItem: 'jewellery',
    variants: [
      {
        sku: 'JW-HUG-PRL-GLD',
        name: 'gold',
        price: rupees(649),
        mrp: rupees(899),
        stock: 3,
        swatchHex: '#C9A96E',
      },
      {
        sku: 'JW-HUG-PRL-SLV',
        name: 'silver',
        price: rupees(649),
        mrp: rupees(899),
        stock: 12,
        swatchHex: '#D9D4CC',
      },
    ],
  },
  {
    slug: 'gold-twist-chunky-hoops',
    name: 'Gold Twist Chunky Hoops',
    category: 'jewellery',
    description: 'Lightweight twisted hoops with a chunky look, for clean-girl days.',
    details: CARE_JEWELLERY,
    tags: ['earrings', 'hoops', 'gold', 'clean girl', 'bestseller'],
    isFeatured: true,
    giftItem: 'jewellery',
    variants: one('JW-HOOP-TWS', 499, 499, 25),
  },
  {
    slug: 'tiny-heart-studs-set-of-6',
    name: 'Tiny Heart Studs, Set of 6',
    category: 'jewellery',
    description: 'Six pairs of tiny heart studs in three finishes, one for every mood.',
    details: CARE_JEWELLERY,
    tags: ['earrings', 'studs', 'heart', 'clean girl'],
    giftItem: 'jewellery',
    variants: one('JW-STD-HRT-6', 349, 449, 18),
  },
  {
    slug: 'bow-pearl-drop-earrings',
    name: 'Bow Pearl Drop Earrings',
    category: 'jewellery',
    description: 'A satin-finish bow with a pearl drop, the coquette classic.',
    details: CARE_JEWELLERY,
    tags: ['earrings', 'drops', 'pearl', 'bow', 'coquette'],
    giftItem: 'jewellery',
    variants: one('JW-DRP-BOW', 599, 599, 4),
  },
  {
    slug: 'kundan-mini-jhumkis',
    name: 'Kundan Mini Jhumkis',
    category: 'jewellery',
    description: 'Petite kundan jhumkis that go from mehendi to college fest.',
    details: CARE_JEWELLERY,
    tags: ['earrings', 'jhumkis', 'desi glam', 'festive', 'gold'],
    giftItem: 'jewellery',
    variants: one('JW-JHM-KND', 799, 999, 9),
  },
  {
    slug: 'crystal-ear-cuff',
    name: 'Crystal Ear Cuff, No Piercing',
    category: 'jewellery',
    description: 'Slides onto the ear, no piercing needed. A little crystal line of shine.',
    details: CARE_JEWELLERY,
    tags: ['earrings', 'cuffs', 'no piercing', 'silver'],
    variants: one('JW-CUF-CRY', 399, 399, 31),
  },
  {
    slug: 'rose-gold-teardrop-studs',
    name: 'Rose Gold Teardrop Studs',
    category: 'jewellery',
    description: 'Simple teardrop studs in a soft rose gold tone.',
    details: CARE_JEWELLERY,
    tags: ['earrings', 'studs', 'rose gold', 'under 299'],
    giftItem: 'jewellery',
    variants: one('JW-STD-TDR', 299, 399, 20),
  },
  {
    slug: 'initial-heart-charm-necklace',
    name: 'Initial Heart Charm Necklace',
    category: 'jewellery',
    description: 'A dainty chain with a heart charm and her initial engraved on it.',
    details: `${CARE_JEWELLERY} Engraved pieces can’t be returned, only replaced if damaged.`,
    tags: ['necklaces', 'heart', 'personalised', 'bridesmaid'],
    isNew: true,
    giftItem: 'jewellery',
    personalisation: { label: 'add her initial', maxLength: 2, fonts: ['script', 'clean'] },
    variants: [
      {
        sku: 'JW-NCK-INI-GLD',
        name: 'gold',
        price: rupees(599),
        mrp: rupees(799),
        stock: 15,
        swatchHex: '#C9A96E',
      },
      {
        sku: 'JW-NCK-INI-RG',
        name: 'rose gold',
        price: rupees(599),
        mrp: rupees(799),
        stock: 10,
        swatchHex: '#E0B8A8',
      },
    ],
  },
  {
    slug: 'heart-locket-bracelet',
    name: 'Heart Locket Bracelet',
    category: 'jewellery',
    description: 'A fine chain bracelet with a tiny opening heart locket.',
    details: CARE_JEWELLERY,
    tags: ['bracelets', 'heart', 'locket', 'coquette', 'bridesmaid'],
    giftItem: 'jewellery',
    variants: one('JW-BRC-LKT', 499, 699, 4),
  },

  // ---------- handbags ----------
  {
    slug: 'daisy-crochet-shoulder-bag',
    name: 'Daisy Crochet Shoulder Bag',
    category: 'handbags',
    description: 'Hand-crocheted shoulder bag with daisy appliqués and a zip pocket inside.',
    details: 'Spot clean only. Approx. 26 × 18 cm with a 55 cm strap.',
    tags: ['shoulder bags', 'crochet', 'daisy', 'clean girl'],
    variants: [
      {
        sku: 'HB-CRO-DSY-CRM',
        name: 'cream',
        price: rupees(1299),
        mrp: rupees(1699),
        stock: 6,
        swatchHex: '#FFF0E0',
      },
      {
        sku: 'HB-CRO-DSY-PNK',
        name: 'pink',
        price: rupees(1299),
        mrp: rupees(1699),
        stock: 4,
        swatchHex: '#FAD9D6',
      },
      {
        sku: 'HB-CRO-DSY-SKY',
        name: 'sky',
        price: rupees(1299),
        mrp: rupees(1699),
        stock: 5,
        swatchHex: '#B5D3E8',
      },
    ],
  },
  {
    slug: 'mini-pearl-handle-bag',
    name: 'Mini Pearl Handle Bag',
    category: 'handbags',
    description: 'A structured mini bag with a pearl top handle and a detachable chain strap.',
    details: 'Faux leather. Wipe clean. Approx. 18 × 12 cm.',
    tags: ['mini', 'pearl', 'old money', 'coquette'],
    isFeatured: true,
    variants: [
      {
        sku: 'HB-MIN-PRL-IVR',
        name: 'ivory',
        price: rupees(1099),
        mrp: rupees(1399),
        stock: 7,
        swatchHex: '#FBF4EA',
      },
      {
        sku: 'HB-MIN-PRL-BLS',
        name: 'blush',
        price: rupees(1099),
        mrp: rupees(1399),
        stock: 5,
        swatchHex: '#F6C9C6',
      },
    ],
  },
  {
    slug: 'zari-potli-bag',
    name: 'Zari Potli Bag',
    category: 'handbags',
    description: 'A drawstring potli with zari embroidery and a beaded tassel.',
    details: 'Dry clean only. Approx. 22 × 20 cm.',
    tags: ['potli', 'desi glam', 'festive'],
    variants: one('HB-PTL-ZAR', 699, 899, 14),
  },

  // ---------- watches ----------
  {
    slug: 'rose-gold-petite-mesh-watch',
    name: 'Rose Gold Petite Mesh Watch',
    category: 'watches',
    description: 'A small round dial on a fine mesh strap with a slide clasp.',
    details: 'Not water resistant. Battery included.',
    tags: ['watches', 'rose gold', 'old money', 'gift pick'],
    isFeatured: true,
    variants: one('WT-MSH-RG', 1899, 2499, 2),
  },
  {
    slug: 'blush-leather-strap-watch',
    name: 'Blush Leather Strap Watch',
    category: 'watches',
    description: 'A minimal dial on a soft blush strap.',
    details: 'Not water resistant. Battery included.',
    tags: ['watches', 'clean girl', 'blush'],
    variants: one('WT-LTH-BLS', 1499, 1999, 8),
  },

  // ---------- tumblers ----------
  {
    slug: 'personalised-name-tumbler-600ml',
    name: 'Personalised Name Tumbler, 600 ml',
    category: 'tumblers',
    description:
      'Double-wall steel tumbler with a straw lid and a carry loop, printed with her name.',
    details:
      'Hand wash only. Not for dishwasher or microwave. Personalised items can’t be returned, only replaced if damaged.',
    tags: ['tumblers', 'personalised', 'blush', 'bridesmaid'],
    isFeatured: true,
    giftItem: 'tumblers',
    personalisation: { label: 'add her name', maxLength: 12, fonts: ['script', 'clean', 'cute'] },
    variants: [
      {
        sku: 'TM-NAM-600-BLS',
        name: 'blush pink',
        price: rupees(799),
        mrp: rupees(999),
        stock: 30,
        swatchHex: '#F6C9C6',
      },
      {
        sku: 'TM-NAM-600-SKY',
        name: 'sky blue',
        price: rupees(799),
        mrp: rupees(999),
        stock: 18,
        swatchHex: '#BFD7EA',
      },
      {
        sku: 'TM-NAM-600-CRM',
        name: 'cream',
        price: rupees(799),
        mrp: rupees(999),
        stock: 22,
        swatchHex: '#F3E6D3',
      },
      {
        sku: 'TM-NAM-600-LLC',
        name: 'lilac',
        price: rupees(799),
        mrp: rupees(999),
        stock: 5,
        swatchHex: '#D8C7E8',
      },
    ],
  },
  {
    slug: 'glass-can-tumbler-bamboo-lid',
    name: 'Glass Can Tumbler with Bamboo Lid',
    category: 'tumblers',
    description: 'A can-shaped glass with a bamboo lid and glass straw for iced coffee.',
    details: 'Hand wash the lid. Approx. 450 ml.',
    tags: ['tumblers', 'glass', 'clean girl'],
    isNew: true,
    giftItem: 'tumblers',
    variants: one('TM-GLS-CAN', 549, 549, 24),
  },

  // ---------- bag charms ----------
  {
    slug: 'bunny-plush-bag-charm',
    name: 'Bunny Plush Bag Charm',
    category: 'bag-charms',
    description: 'A soft little bunny on a gold-tone clasp for your bag or keys.',
    details: 'Spot clean only.',
    tags: ['bag charms', 'bunny', 'blush', 'coquette'],
    isNew: true,
    giftItem: 'charms',
    variants: one('BC-BNY-PLS', 349, 349, 22),
  },
  {
    slug: 'cherry-bow-keychain',
    name: 'Cherry Bow Keychain',
    category: 'bag-charms',
    description: 'Enamel cherries with a tiny satin bow.',
    details: 'Wipe clean.',
    tags: ['bag charms', 'keychains', 'cherry', 'under 299'],
    giftItem: 'charms',
    variants: one('BC-KEY-CHR', 249, 299, 40),
  },

  // ---------- hair ----------
  {
    slug: 'satin-bow-claw-clips-set-of-3',
    name: 'Satin Bow Claw Clips, Set of 3',
    category: 'hair',
    description: 'Three medium claw clips with satin bows in blush, cocoa and ivory.',
    details: 'Holds medium to thick hair.',
    tags: ['claw clips', 'bows', 'blush', 'coquette', 'bestseller'],
    isFeatured: true,
    giftItem: 'hair',
    variants: one('HR-CLW-BOW-3', 399, 399, 40),
  },
  {
    slug: 'pearl-hair-clips-set-of-4',
    name: 'Pearl Hair Clips, Set of 4',
    category: 'hair',
    description: 'Snap clips lined with faux pearls, for a quick polished look.',
    details: 'Best for fine to medium hair.',
    tags: ['hair clips', 'pearl', 'coquette', 'bridesmaid', 'under 299'],
    giftItem: 'hair',
    variants: one('HR-CLP-PRL-4', 299, 349, 26),
  },
  {
    slug: 'velvet-scrunchies-set-of-5',
    name: 'Velvet Scrunchies, Set of 5',
    category: 'hair',
    description: 'Five soft velvet scrunchies in muted rose shades.',
    details: 'Gentle on hair, no metal parts.',
    tags: ['scrunchies', 'bows', 'velvet'],
    giftItem: 'hair',
    variants: one('HR-SCR-VLV-5', 349, 449, 33),
  },

  // ---------- beauty ----------
  {
    slug: 'lip-oil-rosewood',
    name: 'Lip Oil, Rosewood',
    category: 'beauty',
    description: 'A glossy, non-sticky lip oil with a sheer rosewood tint.',
    details: 'Patch test before use. Check the pack for ingredients.',
    tags: ['lip & cheek', 'self-care', 'rosewood'],
    giftItem: 'self-care',
    variants: one('BT-LIP-RSW', 449, 449, 19),
  },
  {
    slug: 'mini-rose-perfume-10ml',
    name: 'Mini Rose Perfume, 10 ml',
    category: 'beauty',
    description: 'A purse-size rose perfume in a tiny glass bottle.',
    details: 'For external use. Check the pack for ingredients.',
    tags: ['perfume', 'self-care', 'rose', 'bridesmaid'],
    giftItem: 'self-care',
    variants: one('BT-PRF-RSE-10', 449, 549, 12),
  },

  // ---------- hampers, bouquets & treats ----------
  {
    slug: 'teddy-chocolate-hamper',
    name: 'Teddy & Chocolate Hamper',
    category: 'hampers',
    description:
      'A soft teddy with a curated mix of chocolates in our blush box with satin ribbon.',
    details: 'Contains chocolates: keep cool and away from sunlight.',
    tags: ['hampers', 'teddy', 'chocolate', 'gift pick'],
    isFeatured: true,
    variants: one('HP-TDY-CHC', 1499, 1499, 12),
  },
  {
    slug: 'kitkat-bouquet-12',
    name: 'KitKat Bouquet, 12 pc',
    category: 'hampers',
    description: 'Twelve KitKats wrapped like a bouquet with tissue and a satin bow.',
    details: 'Contains chocolates: keep cool and away from sunlight.',
    tags: ['bouquets', 'chocolate'],
    variants: one('HP-BQT-KK-12', 699, 699, 15),
  },
  {
    slug: 'kitkat-mini-bouquet',
    name: 'KitKat Mini Bouquet',
    category: 'hampers',
    description: 'A small four-piece KitKat bouquet that fits inside a gift box.',
    details: 'Contains chocolates: keep cool and away from sunlight.',
    tags: ['bouquets', 'chocolate', 'under 299'],
    giftItem: 'treats',
    variants: one('HP-BQT-KK-MINI', 299, 299, 25),
  },
  {
    slug: 'teddy-20cm',
    name: 'Teddy, 20 cm',
    category: 'hampers',
    description: 'A soft 20 cm teddy in blush.',
    details: 'Spot clean only. Not for children under 3.',
    tags: ['teddy', 'plush'],
    giftItem: 'treats',
    variants: one('HP-TDY-20', 399, 399, 18),
  },

  // ---------- ready-made bundles (Gifting Studio) ----------
  {
    slug: 'the-bestie-box',
    name: 'The Bestie Box',
    category: 'hampers',
    description:
      'Huggies, a bag charm and a KitKat bouquet in a blush box with a handwritten note.',
    details: 'Packed by hand. The note is written in our handwriting.',
    tags: ['hampers', 'bundle', 'bestseller'],
    bundle: {
      occasions: ['bestie', 'birthday'],
      inside: 'huggies · bag charm · KitKat bouquet · note',
    },
    variants: one('BN-BESTIE', 1149, 1296, 10),
  },
  {
    slug: 'pamper-me-box',
    name: 'Pamper Me',
    category: 'hampers',
    description: 'A self-care box with lip oil, a mini perfume and scrunchies.',
    details: 'Packed by hand.',
    tags: ['hampers', 'bundle', 'self-care'],
    bundle: { occasions: ['birthday', 'bestie'], inside: 'lip oil · mini perfume · scrunchies' },
    variants: one('BN-PAMPER', 1299, 1496, 8),
  },
  {
    slug: 'birthday-girl-box',
    name: 'Birthday Girl',
    category: 'hampers',
    description: 'A name tumbler, a teddy and chocolates for her big day.',
    details: 'Packed by hand. Tell us the name at checkout.',
    tags: ['hampers', 'bundle', 'birthday'],
    bundle: { occasions: ['birthday'], inside: 'name tumbler · teddy · chocolates' },
    variants: one('BN-BDAY', 1599, 1846, 6),
  },
  {
    slug: 'desi-glam-edit-box',
    name: 'Desi Glam Edit',
    category: 'hampers',
    description: 'Jhumkis, a potli and a festive treat, ready for Rakhi or Diwali.',
    details: 'Packed by hand.',
    tags: ['hampers', 'bundle', 'desi glam', 'festive'],
    bundle: { occasions: ['rakhi & diwali'], inside: 'jhumkis · potli · festive treat' },
    variants: one('BN-DESI', 1799, 2096, 5),
  },
  {
    slug: 'little-love-box',
    name: 'Little Love',
    category: 'hampers',
    description: 'A heart locket bracelet and chocolates, small and sweet.',
    details: 'Packed by hand.',
    tags: ['hampers', 'bundle', 'heart'],
    bundle: { occasions: ['anniversary', 'under ₹999'], inside: 'heart locket · chocolates' },
    variants: one('BN-LOVE', 849, 997, 9),
  },
];

export interface SeedCollection {
  slug: string;
  title: string;
  story: string;
  products: string[];
}

export const seedCollections: SeedCollection[] = [
  {
    slug: 'coquette-edit',
    title: 'coquette',
    story: 'Bows, pearls and blush everything.',
    products: [
      'bow-pearl-drop-earrings',
      'pearl-drop-huggie-hoops',
      'satin-bow-claw-clips-set-of-3',
      'bunny-plush-bag-charm',
      'pearl-hair-clips-set-of-4',
      'heart-locket-bracelet',
      'mini-pearl-handle-bag',
    ],
  },
  {
    slug: 'clean-girl',
    title: 'clean girl',
    story: 'Gold hoops, glass tumblers and nothing extra.',
    products: [
      'gold-twist-chunky-hoops',
      'tiny-heart-studs-set-of-6',
      'glass-can-tumbler-bamboo-lid',
      'blush-leather-strap-watch',
      'daisy-crochet-shoulder-bag',
    ],
  },
  {
    slug: 'old-money',
    title: 'old money',
    story: 'Quiet pieces that look like they were always yours.',
    products: ['rose-gold-petite-mesh-watch', 'mini-pearl-handle-bag', 'pearl-drop-huggie-hoops'],
  },
  {
    slug: 'desi-glam',
    title: 'desi glam',
    story: 'Jhumkis, potli bags and gold everything.',
    products: ['kundan-mini-jhumkis', 'zari-potli-bag', 'desi-glam-edit-box'],
  },
  {
    slug: 'under-499',
    title: 'under ₹499',
    story: 'Little things that make a big day.',
    products: [
      'gold-twist-chunky-hoops',
      'tiny-heart-studs-set-of-6',
      'crystal-ear-cuff',
      'rose-gold-teardrop-studs',
      'heart-locket-bracelet',
      'bunny-plush-bag-charm',
      'cherry-bow-keychain',
      'satin-bow-claw-clips-set-of-3',
      'pearl-hair-clips-set-of-4',
      'velvet-scrunchies-set-of-5',
      'lip-oil-rosewood',
      'mini-rose-perfume-10ml',
      'kitkat-mini-bouquet',
      'teddy-20cm',
    ],
  },
  {
    // "Shop the look" on the home page (pieces in hotspot order).
    slug: 'the-brunch-look',
    title: 'brunch, but make it pearls',
    story: 'A pearl huggie, a bunny charm and a daisy bag.',
    products: ['pearl-drop-huggie-hoops', 'bunny-plush-bag-charm', 'daisy-crochet-shoulder-bag'],
  },
  {
    slug: 'bridesmaid-gifts',
    title: 'bridesmaid gifts',
    story: 'For the girls who stood by you.',
    products: [
      'initial-heart-charm-necklace',
      'personalised-name-tumbler-600ml',
      'heart-locket-bracelet',
      'mini-rose-perfume-10ml',
      'pearl-hair-clips-set-of-4',
    ],
  },
];

/** Box sizes from the Gifting Studio canvas. */
export const seedGiftBoxes = [
  { name: 'mini box', capacity: 3, price: rupees(149), sort: 0 },
  { name: 'classic box', capacity: 6, price: rupees(199), sort: 1 },
  { name: 'grand box', capacity: 9, price: rupees(299), sort: 2 },
];

export const seedGiftWraps = [
  { name: 'blush satin', hex: '#F6C9C6', price: 0 },
  { name: 'ivory & gold', hex: '#F3E6D3', price: 0 },
  { name: 'deep rose', hex: '#B67477', price: 0 },
];

/** "₹100 off your first order" from the canvas. */
export const seedCoupons = [
  {
    code: 'HELLOBAE',
    type: 'flat' as const,
    value: rupees(100),
    maxDiscount: null,
    minOrder: 0,
    maxUses: null,
    firstOrderOnly: true,
    isActive: true,
  },
];
