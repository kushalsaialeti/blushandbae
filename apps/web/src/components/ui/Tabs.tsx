'use client';

import * as RadixTabs from '@radix-ui/react-tabs';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface TabItem<V extends string> {
  value: V;
  label: ReactNode;
  content: ReactNode;
}

export interface TabsProps<V extends string> {
  items: readonly TabItem<V>[];
  value: V;
  onValueChange: (value: V) => void;
  /** Accessible name for the tab list. */
  label: string;
  /** "pill" sits the chips inside a paper capsule (Gifting Studio mode tabs). */
  variant?: 'chips' | 'pill';
  listClassName?: string;
  className?: string;
}

/** Chips with role=tab (the "what everyone's adding" tabs); arrow keys move between tabs. */
export function Tabs<V extends string>({
  items,
  value,
  onValueChange,
  label,
  variant = 'chips',
  listClassName,
  className,
}: TabsProps<V>) {
  return (
    <RadixTabs.Root
      value={value}
      onValueChange={(v) => {
        const match = items.find((i) => i.value === v);
        if (match) onValueChange(match.value);
      }}
      className={className}
    >
      <RadixTabs.List
        aria-label={label}
        className={cn(
          'inline-flex gap-1.5',
          variant === 'pill' && 'rounded-pill bg-paper p-1.5',
          listClassName,
        )}
      >
        {items.map((item) => (
          <RadixTabs.Trigger
            key={item.value}
            value={item.value}
            className={cn('chip', variant === 'pill' && 'h-[42px] border-0 px-[22px]')}
          >
            {item.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {items.map((item) => (
        <RadixTabs.Content key={item.value} value={item.value} className="outline-none">
          {item.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
