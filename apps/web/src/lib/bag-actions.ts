'use client';

/**
 * "Add to bag" from anywhere (section 6.2): the line goes in the bag, a small thumbnail flies
 * along a curve to the bag icon (500 ms), the count bumps, the drawer opens, and add_to_cart is
 * recorded. Reduced motion skips the flight.
 */
import type { Paise, ProductSummary } from '@bb/shared';
import { track } from './analytics';
import { useCartStore, type CartPersonalisation } from './cart';
import { useUiStore } from './ui';

export interface AddedItem {
  variantId: string;
  productId: string;
  name: string;
  variantName?: string;
  price: Paise;
  quantity: number;
  category?: string;
  personalisation?: CartPersonalisation;
}

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Flies a thumbnail from `from` to the header bag icon. */
export function flyToBag(from: Element | null, image: string | null): Promise<void> {
  const target = document.querySelector('[data-bag-icon]');
  if (!from || !target || reducedMotion()) return Promise.resolve();
  const a = from.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  if (a.width === 0 || b.width === 0) return Promise.resolve();
  const size = 56;
  const dot = document.createElement('div');
  dot.setAttribute('aria-hidden', 'true');
  Object.assign(dot.style, {
    position: 'fixed',
    left: `${a.left + a.width / 2 - size / 2}px`,
    top: `${a.top + a.height / 2 - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: '50%',
    zIndex: '90',
    pointerEvents: 'none',
    background: image ? `center / cover no-repeat url("${image}")` : 'var(--color-petal)',
    boxShadow: '0 12px 24px -12px rgba(143,79,85,.6)',
  });
  document.body.appendChild(dot);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  // A curve: up and over, then down into the icon, shrinking as it lands.
  const anim = dot.animate(
    [
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      {
        transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 80}px) scale(0.7)`,
        opacity: 1,
        offset: 0.5,
      },
      { transform: `translate(${dx}px, ${dy}px) scale(0.2)`, opacity: 0.4 },
    ],
    { duration: 500, easing: 'cubic-bezier(.22, 1, .36, 1)' },
  );
  return anim.finished.then(
    () => {
      dot.remove();
    },
    () => {
      dot.remove();
    },
  );
}

export function addToBag(
  item: AddedItem,
  options: { from?: Element | null; image?: string | null; openDrawer?: boolean } = {},
): void {
  useCartStore.getState().add(item.variantId, item.quantity, item.personalisation);
  track({
    name: 'add_to_cart',
    value: item.price * item.quantity,
    items: [
      {
        item_id: item.productId,
        item_name: item.name,
        price: item.price / 100,
        quantity: item.quantity,
        ...(item.variantName && item.variantName !== 'default'
          ? { item_variant: item.variantName }
          : {}),
        ...(item.category ? { item_category: item.category } : {}),
      },
    ],
  });
  void flyToBag(options.from ?? null, options.image ?? null).then(() => {
    if (options.openDrawer !== false) useUiStore.getState().setBagOpen(true);
  });
}

/** Several quick-addable products at once ("add all 3", "add the trio"): one flight, one event. */
export function addProductsToBag(
  products: readonly ProductSummary[],
  options: { from?: Element | null } = {},
): void {
  const addable = products.filter((p) => p.quickAddVariantId !== null && p.stockLeft > 0);
  if (addable.length === 0) return;
  const cart = useCartStore.getState();
  for (const p of addable) if (p.quickAddVariantId) cart.add(p.quickAddVariantId, 1);
  track({
    name: 'add_to_cart',
    value: addable.reduce((s, p) => s + p.price, 0),
    items: addable.map((p) => ({
      item_id: p.id,
      item_name: p.name,
      price: p.price / 100,
      quantity: 1,
      item_category: p.categorySlug,
    })),
  });
  void flyToBag(options.from ?? null, addable[0]?.images[0] ?? null).then(() => {
    useUiStore.getState().setBagOpen(true);
  });
}
