'use client';

import * as RadixSelect from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface SelectOption<V extends string> {
  value: V;
  label: string;
  /** Shown but not pickable (e.g. a status this admin isn't allowed to set). */
  disabled?: boolean;
}

export interface SelectProps<V extends string> {
  value: V;
  onValueChange: (value: V) => void;
  options: readonly SelectOption<V>[];
  label: ReactNode;
  hideLabel?: boolean;
  /** Text before the value inside the trigger, e.g. "sort:" (PLP sort menu). */
  prefix?: string;
  error?: string;
  className?: string;
  triggerClassName?: string;
}

/** Pill select from the PLP sort menu: paper dropdown, line border, blush highlight. */
export function Select<V extends string>({
  value,
  onValueChange,
  options,
  label,
  hideLabel,
  prefix,
  error,
  className,
  triggerClassName,
}: SelectProps<V>) {
  const id = useId();
  const current = options.find((o) => o.value === value);
  return (
    <div className={className}>
      <label id={`${id}-label`} className={cn('field-label', hideLabel && 'sr-only')}>
        {label}
      </label>
      <RadixSelect.Root
        value={value}
        onValueChange={(v) => {
          const match = options.find((o) => o.value === v);
          if (match) onValueChange(match.value);
        }}
      >
        <RadixSelect.Trigger
          aria-labelledby={`${id}-label`}
          aria-invalid={error ? true : undefined}
          className={cn(
            'chip h-[42px] min-w-[230px] justify-between data-[state=open]:border-cocoa',
            triggerClassName,
          )}
        >
          <span>
            {prefix ? `${prefix} ` : ''}
            <RadixSelect.Value>{current?.label}</RadixSelect.Value>
          </span>
          <RadixSelect.Icon>
            <ChevronDown aria-hidden size={16} strokeWidth={1.6} />
          </RadixSelect.Icon>
        </RadixSelect.Trigger>
        <RadixSelect.Portal>
          <RadixSelect.Content
            position="popper"
            sideOffset={6}
            className="drop-in z-[60] min-w-[var(--radix-select-trigger-width)] rounded-[16px] border border-line bg-paper p-2 shadow-[0_20px_40px_-20px_rgba(143,79,85,0.5)]"
          >
            <RadixSelect.Viewport>
              {options.map((o) => (
                <RadixSelect.Item
                  key={o.value}
                  value={o.value}
                  disabled={o.disabled ?? false}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-[10px] px-3 py-2.5 text-[14px] text-ink outline-none select-none data-[disabled]:cursor-not-allowed data-[disabled]:text-cocoa-700 data-[highlighted]:bg-blush data-[state=checked]:bg-blush"
                >
                  <RadixSelect.ItemText>{o.label}</RadixSelect.ItemText>
                  <RadixSelect.ItemIndicator>
                    <Check aria-hidden size={15} strokeWidth={1.8} className="text-rose" />
                  </RadixSelect.ItemIndicator>
                </RadixSelect.Item>
              ))}
            </RadixSelect.Viewport>
          </RadixSelect.Content>
        </RadixSelect.Portal>
      </RadixSelect.Root>
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
