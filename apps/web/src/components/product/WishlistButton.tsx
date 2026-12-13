'use client';

import { useState } from 'react';
import { cn } from '@/lib/cn';

const PETALS = [
  { dx: '-18px', dy: '-16px' },
  { dx: '18px', dy: '-14px' },
  { dx: '-20px', dy: '10px' },
  { dx: '20px', dy: '12px' },
  { dx: '0px', dy: '-22px' },
] as const;

export function HeartIcon({ filled, size = 20 }: { filled: boolean; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'var(--color-heart)' : 'none'}
      stroke={filled ? 'var(--color-heart)' : 'currentColor'}
      strokeWidth={1.6}
      aria-hidden
    >
      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
    </svg>
  );
}

export interface WishlistButtonProps {
  productName: string;
  active: boolean;
  onToggle: () => void;
  /** "card" floats over product media; "plain" is the 52 px outline button on the PDP. */
  variant?: 'card' | 'plain';
  className?: string;
}

/**
 * Wishlist heart: aria-pressed toggle. Turning it on pops the heart (1 → 1.3 → 0.92 → 1) and
 * bursts five heart-petals outward (600 ms). Reduced motion keeps only the colour change.
 */
export function WishlistButton({
  productName,
  active,
  onToggle,
  variant = 'card',
  className,
}: WishlistButtonProps) {
  const [burst, setBurst] = useState(0);
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={
        active ? `Remove ${productName} from wishlist` : `Save ${productName} to wishlist`
      }
      onClick={() => {
        if (!active) setBurst((n) => n + 1);
        onToggle();
      }}
      className={cn(variant === 'card' ? 'wish' : 'btn btn-line btn-icon shrink-0', className)}
    >
      <span key={burst} className={cn('relative flex', burst > 0 && active && 'pop')}>
        <HeartIcon filled={active} size={variant === 'card' ? 20 : 22} />
        {burst > 0 && active
          ? PETALS.map((p) => (
              <i
                key={`${p.dx}${p.dy}`}
                aria-hidden
                className="petal"
                style={{ ['--dx' as string]: p.dx, ['--dy' as string]: p.dy }}
              />
            ))
          : null}
      </span>
    </button>
  );
}
