import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Arched shapes from the store's shelves:
 * - product: 4:5, 18 px arched top (product images)
 * - niche:   3:4, full store arch (category and campaign tiles)
 * - thumb:   small arch for bag lines and thumbnails (half-width radius)
 */
export type ArchShape = 'product' | 'niche' | 'thumb';

const SHAPES: Record<ArchShape, string> = {
  product: 'aspect-[4/5] rounded-[18px_18px_4px_4px]',
  niche: 'aspect-[3/4] rounded-[999px_999px_10px_10px]',
  thumb: 'rounded-[999px_999px_8px_8px]',
};

export interface ArchFrameProps {
  shape?: ArchShape;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

export function ArchFrame({ shape = 'product', children, className, style }: ArchFrameProps) {
  return (
    <div
      className={cn('relative overflow-hidden bg-blush', SHAPES[shape], className)}
      style={style}
    >
      {children}
    </div>
  );
}
