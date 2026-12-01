'use client';

import { LOW_STOCK_THRESHOLD, formatINR, percentOff, type Paise } from '@bb/shared';
import Image from '@/components/ui/Image';
import Link from 'next/link';
import { Placeholder, toneFor, type PlaceholderTone } from '@/components/brand/Placeholder';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/cn';
import { WishlistButton } from './WishlistButton';

export interface ProductCardData {
  id: string;
  slug: string;
  name: string;
  price: Paise;
  mrp: Paise;
  badge?: string | null;
  /** First image is the main photo; the second fades in on hover. Empty = placeholders. */
  images: readonly string[];
  rating?: { average: number; count: number } | null;
  /** Units left in the default variant (null when not tracked). */
  stockLeft?: number | null;
  /** Hex colours of the variants. */
  swatches?: readonly { name: string; hex: string }[];
}

export interface ProductCardProps {
  product: ProductCardData;
  wished: boolean;
  onToggleWish: () => void;
  /**
   * Adds the default variant straight to the bag. When omitted (the product needs a choice,
   * e.g. a name to print), the pill links to the product page instead.
   */
  /** Gets the tapped button (the bag thumbnail flies from it). */
  onQuickAdd?: ((from: HTMLElement) => void) | undefined;
  /** Load the first image eagerly (above-the-fold rails). */
  priority?: boolean;
  /** Smaller type for 2-up mobile grids and rails. */
  compact?: boolean;
  /** Responsive sizes for next/image. */
  sizes?: string;
  className?: string;
}

/**
 * Product card from the canvas: 4:5 arched media with hover image swap, badge, "only n left",
 * wishlist heart with petal burst, quick-add pill that rises on hover/focus (always shown on
 * touch), rating, name, price + MRP + % off and colour swatches.
 */
export function ProductCard({
  product,
  wished,
  onToggleWish,
  onQuickAdd,
  priority = false,
  compact = false,
  sizes = '(min-width: 1024px) 25vw, 50vw',
  className,
}: ProductCardProps) {
  const href = `/products/${product.slug}`;
  const off = percentOff(product.price, product.mrp);
  const low =
    product.stockLeft !== null &&
    product.stockLeft !== undefined &&
    product.stockLeft > 0 &&
    product.stockLeft <= LOW_STOCK_THRESHOLD;
  const soldOut = product.stockLeft === 0;
  const [main, alt] = product.images;
  const tone: PlaceholderTone = toneFor(product.id);
  const altTone: PlaceholderTone = toneFor(`${product.id}-alt`);
  const priceText = formatINR(product.price);

  return (
    <article className={cn('card', className)}>
      {/* The frame anchors the heart and quick add to the photo, not the whole card. */}
      <div className="frame">
        <Link href={href} className="media" tabIndex={-1} aria-hidden>
          {main ? (
            <Image src={main} alt="" fill sizes={sizes} preload={priority} className="img" />
          ) : (
            <Placeholder tone={tone} />
          )}
          {alt ? (
            <Image src={alt} alt="" fill sizes={sizes} className="img alt" />
          ) : (
            <Placeholder tone={altTone} className="alt" label="on model" />
          )}
          {product.badge ? <Badge className="tag">{product.badge}</Badge> : null}
          {low ? <span className="low">only {product.stockLeft} left</span> : null}
          {soldOut ? <span className="low">sold out</span> : null}
        </Link>

        <WishlistButton productName={product.name} active={wished} onToggle={onToggleWish} />

        {soldOut ? null : onQuickAdd ? (
          <button
            type="button"
            className="qa btn btn-dark btn-sm"
            onClick={(e) => {
              onQuickAdd(e.currentTarget);
            }}
            aria-label={`quick add · ${priceText}, ${product.name}`}
          >
            <span className="qa-text">quick add · {priceText}</span>
            <span className="qa-plus" aria-hidden>
              +
            </span>
          </button>
        ) : (
          <Link
            href={href}
            className="qa btn btn-dark btn-sm"
            aria-label={`choose options for ${product.name}`}
          >
            <span className="qa-text">choose options</span>
            <span className="qa-plus" aria-hidden>
              +
            </span>
          </Link>
        )}
      </div>

      <div className="info">
        {product.rating && product.rating.count > 0 ? (
          <div className={cn('rating', compact ? 'text-[11px]' : 'text-[11px] lg:text-[12px]')}>
            <span className="text-ink">
              <span aria-hidden>★ </span>
              <span className="sr-only">Rated </span>
              {product.rating.average.toFixed(1)}
            </span>
            <span>
              ({product.rating.count}
              <span className="sr-only"> reviews</span>)
            </span>
          </div>
        ) : null}
        <Link
          href={href}
          className={cn('name', compact ? 'text-[13px]' : 'text-[13px] lg:text-[15px]')}
        >
          {product.name}
        </Link>
        <div className="flex items-baseline gap-2">
          <span className={cn('price', compact ? 'text-[14px]' : 'text-[14px] lg:text-[16px]')}>
            {priceText}
          </span>
          {off > 0 ? (
            <>
              <span className={cn('mrp', compact ? 'text-[12px]' : 'text-[12px] lg:text-[13px]')}>
                <span className="sr-only">MRP </span>
                {formatINR(product.mrp)}
              </span>
              <span className={cn('off', compact ? 'text-[12px]' : 'text-[12px] lg:text-[13px]')}>
                {off}% off
              </span>
            </>
          ) : null}
        </div>
        {product.swatches && product.swatches.length > 1 ? (
          <ul className="mt-1 flex list-none gap-1.5 p-0" aria-label="colours">
            {product.swatches.map((s) => (
              <li key={s.hex + s.name} className="flex">
                <span className="sw" style={{ background: s.hex }} title={s.name} />
                <span className="sr-only">{s.name}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  );
}
