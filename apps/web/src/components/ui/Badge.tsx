import type { ComponentPropsWithRef } from 'react';
import { cn } from '@/lib/cn';

export interface BadgeProps extends ComponentPropsWithRef<'span'> {
  /** Adds the line border used when a badge sits on paper rather than on an image. */
  outlined?: boolean;
}

/** 11 px 600, rose on paper, lowercase ("new", "customise", "bestseller"). */
export function Badge({ outlined, className, ...props }: BadgeProps) {
  return <span className={cn('badge', outlined && 'border border-line', className)} {...props} />;
}
