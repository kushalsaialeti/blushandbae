'use client';

import * as RadixSwitch from '@radix-ui/react-switch';
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
}

/** On/off toggle for settings (ink when on). 44 px wide, with a 44 px hit area. */
export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
  className,
}: SwitchProps) {
  const id = useId();
  return (
    <div className={cn('flex items-center justify-between gap-4', className)}>
      <label htmlFor={id} className="cursor-pointer text-[15px]">
        <span className="block">{label}</span>
        {description ? (
          <span id={`${id}-desc`} className="muted block text-[13px]">
            {description}
          </span>
        ) : null}
      </label>
      <RadixSwitch.Root
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        aria-describedby={description ? `${id}-desc` : undefined}
        className="relative h-[26px] w-[44px] shrink-0 rounded-pill bg-line transition-colors duration-200 before:absolute before:-inset-y-[9px] before:inset-x-0 before:content-[''] disabled:opacity-50 data-[state=checked]:bg-ink"
      >
        <RadixSwitch.Thumb className="block size-[20px] translate-x-[3px] rounded-full bg-paper shadow-[0_1px_3px_rgba(74,46,36,0.3)] transition-transform duration-200 ease-[var(--ease-out)] data-[state=checked]:translate-x-[21px]" />
      </RadixSwitch.Root>
    </div>
  );
}
