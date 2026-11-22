import type { CSSProperties } from 'react';
import { cn } from '@/lib/cn';

export interface SkeletonProps {
  className?: string;
  style?: CSSProperties;
}

/** Content-shaped placeholder with a slow rosegold shimmer (1.6 s). Decorative only. */
export function Skeleton({ className, style }: SkeletonProps) {
  return <span aria-hidden className={cn('skeleton block', className)} style={style} />;
}

/** Skeleton in the exact shape of a ProductCard. */
export function ProductCardSkeleton() {
  return (
    <div aria-hidden>
      <Skeleton className="aspect-[4/5] rounded-[18px_18px_4px_4px]" />
      <Skeleton className="mt-3.5 h-3 w-1/3" />
      <Skeleton className="mt-2 h-4 w-4/5" />
      <Skeleton className="mt-2 h-4 w-1/2" />
    </div>
  );
}
