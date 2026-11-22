import type { ComponentPropsWithRef, ElementType, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface HeartsBandProps extends ComponentPropsWithRef<'section'> {
  /** Render as another element (a div inside a card, for example). */
  as?: ElementType;
  children: ReactNode;
}

/**
 * A blush band with the hand-drawn hearts pattern (320 px tile). Only for the hero, the Gifting
 * Studio and the newsletter; never behind product photos or long text.
 */
export function HeartsBand({
  as: Tag = 'section',
  className,
  children,
  ...props
}: HeartsBandProps) {
  return (
    <Tag className={cn('hearts-bg bg-blush', className)} {...props}>
      {children}
    </Tag>
  );
}
