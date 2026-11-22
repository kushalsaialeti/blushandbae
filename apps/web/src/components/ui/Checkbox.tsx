'use client';

import * as RadixCheckbox from '@radix-ui/react-checkbox';
import { Check } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface CheckboxProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: ReactNode;
  /** Secondary line under the label (e.g. "blush box, satin ribbon, handwritten note"). */
  description?: ReactNode;
  /** Right-aligned text, e.g. a price. */
  aside?: ReactNode;
  disabled?: boolean;
  name?: string;
  id?: string;
  className?: string;
}

/** 18 px ink checkbox with its label; the whole row is clickable. */
export function Checkbox({
  checked,
  onCheckedChange,
  label,
  description,
  aside,
  disabled,
  name,
  id,
  className,
}: CheckboxProps) {
  const autoId = useId();
  const boxId = id ?? autoId;
  return (
    <div className={cn('flex items-center gap-3 text-[14px]', disabled && 'opacity-50', className)}>
      <RadixCheckbox.Root
        id={boxId}
        name={name}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(v) => {
          onCheckedChange(v === true);
        }}
        aria-describedby={description ? `${boxId}-desc` : undefined}
        className="relative flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border-[1.5px] border-ink bg-paper transition-colors duration-200 before:absolute before:-inset-[13px] before:content-[''] data-[state=checked]:bg-ink"
      >
        <RadixCheckbox.Indicator>
          <Check aria-hidden size={13} strokeWidth={2.4} className="text-paper" />
        </RadixCheckbox.Indicator>
      </RadixCheckbox.Root>
      <label htmlFor={boxId} className="flex-1 cursor-pointer leading-snug">
        <span className="block">{label}</span>
        {description ? (
          <span id={`${boxId}-desc`} className="muted block text-[13px]">
            {description}
          </span>
        ) : null}
      </label>
      {aside ? <span className="price">{aside}</span> : null}
    </div>
  );
}
