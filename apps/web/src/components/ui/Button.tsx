import { Slot } from '@radix-ui/react-slot';
import type { ComponentPropsWithRef } from 'react';
import { cn } from '@/lib/cn';

export type ButtonVariant = 'dark' | 'line' | 'rose' | 'light' | 'outline-light';
export type ButtonSize = 'md' | 'sm';

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  /** dark = ink fill · line = ink outline, fills on hover · rose = buy now · light / outline-light = on dark bands */
  variant?: ButtonVariant;
  /** md = 52 px · sm = 44 px */
  size?: ButtonSize;
  /** Square icon-only button (needs an aria-label). */
  icon?: boolean;
  /** Render the child element (e.g. a Next <Link>) with button styles. */
  asChild?: boolean;
  fullWidth?: boolean;
}

export function buttonClass({
  variant = 'dark',
  size = 'md',
  icon = false,
  fullWidth = false,
  className,
}: Pick<ButtonProps, 'variant' | 'size' | 'icon' | 'fullWidth' | 'className'>): string {
  return cn(
    'btn',
    `btn-${variant}`,
    size === 'sm' && 'btn-sm',
    icon && 'btn-icon',
    fullWidth && 'w-full',
    className,
  );
}

export function Button({
  variant,
  size,
  icon,
  fullWidth,
  asChild = false,
  className,
  type,
  ...props
}: ButtonProps) {
  const cls = buttonClass({ variant, size, icon, fullWidth, className });
  if (asChild) return <Slot className={cls} {...props} />;
  return <button type={type ?? 'button'} className={cls} {...props} />;
}
