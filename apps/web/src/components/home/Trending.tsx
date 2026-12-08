'use client';

import type { SectionProps, ProductSummary } from '@bb/shared';
import Link from 'next/link';
import { useState } from 'react';
import { StoreProductCard } from '@/components/product/StoreProductCard';
import { buttonClass } from '@/components/ui/Button';
import { Tabs } from '@/components/ui/Tabs';

type TabKey = 'trending' | 'best' | 'gifts';

/** "what everyone's adding": chips with role=tab switching an 8-card grid. */
export function Trending({
  content,
  trending,
  bestsellers,
  gifts,
}: {
  content: SectionProps<'trending'>;
  trending: readonly ProductSummary[];
  bestsellers: readonly ProductSummary[];
  gifts: readonly ProductSummary[];
}) {
  const [tab, setTab] = useState<TabKey>('trending');
  const grid = (items: readonly ProductSummary[]) => (
    <ul className="m-0 mt-[18px] grid list-none grid-cols-2 gap-x-3 gap-y-6 p-0 lg:mt-[34px] lg:grid-cols-4 lg:gap-x-6 lg:gap-y-10">
      {items.slice(0, 8).map((p) => (
        <li key={p.id}>
          <StoreProductCard product={p} sizes="(min-width: 1024px) 25vw, 50vw" />
        </li>
      ))}
    </ul>
  );
  const items = [
    { value: 'trending' as const, label: content.tabs.trending, content: grid(trending) },
    { value: 'best' as const, label: content.tabs.bestsellers, content: grid(bestsellers) },
    { value: 'gifts' as const, label: content.tabs.gifts, content: grid(gifts) },
  ].filter(
    (t) =>
      (t.value === 'trending' ? trending : t.value === 'best' ? bestsellers : gifts).length > 0,
  );
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="trending-title" className="reveal page-x pt-10 lg:pt-24">
      <h2 id="trending-title" className="h2 m-0 text-center">
        {content.heading.before ? `${content.heading.before} ` : null}
        <span className="script text-[42px] lg:text-[64px]">{content.heading.script}</span>
        {content.heading.after ? ` ${content.heading.after}` : null}
      </h2>
      <div className="mt-3.5 lg:mt-[22px]">
        <Tabs
          label="Popular products"
          value={tab}
          onValueChange={setTab}
          listClassName="flex justify-center [&_.chip]:h-9 [&_.chip]:px-3.5 [&_.chip]:text-[13px] lg:[&_.chip]:h-[38px] lg:[&_.chip]:px-4 lg:[&_.chip]:text-[14px]"
          items={items}
        />
      </div>
      <Link
        href={content.viewAll.href}
        className={buttonClass({
          variant: 'line',
          fullWidth: true,
          className: 'mt-[22px] lg:hidden',
        })}
      >
        {content.viewAll.label}
      </Link>
    </section>
  );
}
