'use client';

import type { ProductSummary } from '@bb/shared';
import { useCartStore } from '@/lib/cart';
import { useUiStore } from '@/lib/ui';
import { useWishlistStore } from '@/lib/wishlist';
import { ProductCard } from './ProductCard';

export interface StoreProductCardProps {
  product: ProductSummary;
  priority?: boolean;
  compact?: boolean;
  sizes?: string;
  className?: string;
}

/**
 * ProductCard wired to the bag and wishlist. Quick add puts the default variant in the bag and
 * opens the drawer; products that need a choice (personalisation) link to their page instead.
 */
export function StoreProductCard({
  product,
  priority,
  compact,
  sizes,
  className,
}: StoreProductCardProps) {
  const hydrated = useUiStore((s) => s.hydrated);
  const wished = useWishlistStore((s) => s.productIds.includes(product.id));
  const toggleWish = useWishlistStore((s) => s.toggle);
  const add = useCartStore((s) => s.add);
  const openBag = useUiStore((s) => s.setBagOpen);
  const variantId = product.quickAddVariantId;

  return (
    <ProductCard
      product={product}
      wished={hydrated && wished}
      onToggleWish={() => {
        toggleWish(product.id);
      }}
      onQuickAdd={
        variantId
          ? () => {
              add(variantId, 1);
              openBag(true);
            }
          : undefined
      }
      priority={priority}
      compact={compact}
      sizes={sizes}
      className={className}
    />
  );
}
