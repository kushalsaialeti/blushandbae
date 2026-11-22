import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface OrnamentProps {
  /** Centre text; defaults to the ♡ from the logo tagline. */
  children?: ReactNode;
  className?: string;
}

/**
 * ♡ with rosegold hairlines fading out each side. Decorative unless it carries text; caption
 * text is cocoa-700 so it stays readable (rosegold is decoration-only at small sizes).
 */
export function Ornament({ children, className }: OrnamentProps) {
  return (
    <div
      className={cn('orn text-[14px]', children ? 'text-cocoa-700' : undefined, className)}
      aria-hidden={children ? undefined : true}
    >
      {children ?? '♡'}
    </div>
  );
}
