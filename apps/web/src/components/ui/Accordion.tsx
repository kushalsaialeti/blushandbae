'use client';

import * as RadixAccordion from '@radix-ui/react-accordion';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface AccordionItem {
  id: string;
  title: ReactNode;
  content: ReactNode;
}

export interface AccordionProps {
  items: readonly AccordionItem[];
  /** Item open on first render (the PDP opens the first one). */
  defaultOpen?: string;
  className?: string;
  /** Lighter variant used on dark bands (mobile footer). */
  tone?: 'default' | 'on-dark';
}

/** Hairline accordion from the PDP: one open at a time, + / − sign, content rises in. */
export function Accordion({ items, defaultOpen, className, tone = 'default' }: AccordionProps) {
  const onDark = tone === 'on-dark';
  return (
    <RadixAccordion.Root
      type="single"
      collapsible
      defaultValue={defaultOpen}
      className={cn(!onDark && 'border-t border-line', className)}
    >
      {items.map((item) => (
        <RadixAccordion.Item
          key={item.id}
          value={item.id}
          className={cn('border-b', onDark ? 'border-blush-ink/40' : 'border-line')}
        >
          <RadixAccordion.Header asChild>
            <h3 className="m-0">
              <RadixAccordion.Trigger
                className={cn(
                  'group flex w-full items-center justify-between border-0 bg-transparent py-[18px] text-left text-[15px]',
                  onDark ? 'font-normal tracking-[0.06em] text-paper' : 'font-medium text-ink',
                )}
              >
                {item.title}
                <span aria-hidden className="text-[18px] leading-none">
                  <span className="group-data-[state=open]:hidden">+</span>
                  <span className="hidden group-data-[state=open]:inline">−</span>
                </span>
              </RadixAccordion.Trigger>
            </h3>
          </RadixAccordion.Header>
          <RadixAccordion.Content
            className={cn(
              'rise pb-[18px] text-[14px] leading-[1.65] [animation-duration:0.32s]',
              onDark ? 'text-paper' : 'text-cocoa-700',
            )}
          >
            {item.content}
          </RadixAccordion.Content>
        </RadixAccordion.Item>
      ))}
    </RadixAccordion.Root>
  );
}
