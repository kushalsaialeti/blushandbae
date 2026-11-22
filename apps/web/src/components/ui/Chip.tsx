import type { ComponentPropsWithRef } from 'react';
import { cn } from '@/lib/cn';

export interface ChipProps extends ComponentPropsWithRef<'button'> {
  /** Selected state: ink fill. Exposed to assistive tech as aria-pressed. */
  on?: boolean;
  /** Smaller 34 px chip used in dense filter rows on the canvas. */
  compact?: boolean;
}

/** 38 px pill with a line border; `on` = ink fill. A toggle button by default. */
export function Chip({ on, compact, className, type, ...props }: ChipProps) {
  return (
    <button
      type={type ?? 'button'}
      aria-pressed={props.role === 'tab' || props.role === 'radio' ? undefined : on}
      className={cn('chip', on && 'on', compact && 'h-[34px] px-3.5 text-[13px]', className)}
      {...props}
    />
  );
}
