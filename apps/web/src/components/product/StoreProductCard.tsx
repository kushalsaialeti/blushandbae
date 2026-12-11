'use client';

import type { ProductSummary } from '@bb/shared';
import { addToBag } from '@/lib/bag-actions';
import { useUiStore } from '@/lib/ui';
import { toggleWishlist } from '@/lib/session';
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
  const variantId = product.quickAddVariantId;

  return (
    <ProductCard
      product={product}
      wished={hydrated && wished}
      onToggleWish={() => {
        void toggleWishlist(product.id);
      }}
      onQuickAdd={
        variantId
          ? (from: HTMLElement) => {
              addToBag(
                {
                  variantId,
                  productId: product.id,
                  name: product.name,
                  price: product.price,
                  quantity: 1,
                  category: product.categorySlug,
                },
                { from, image: product.images[0] ?? null },
              );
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
