'use client';

import { formatINR, type CollectionDetail } from '@bb/shared';
import { Plus } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { Placeholder, toneFor } from '@/components/brand/Placeholder';
import { useCartStore } from '@/lib/cart';
import { cn } from '@/lib/cn';
import { splitScript } from '@/lib/format';
import { useUiStore } from '@/lib/ui';

/** Hotspot positions on the look photo, in the collection's product order. */
const SPOTS = [
  { x: '46%', y: '24%' },
  { x: '30%', y: '62%' },
  { x: '62%', y: '66%' },
] as const;

/**
 * "Shop the look": a look photo with numbered pulsing hotspots; each highlights its product row.
 * The pieces come from the "the-brunch-look" collection, so the owner can change them.
 */
export function ShopTheLook({ look }: { look: CollectionDetail }) {
  const [active, setActive] = useState(0);
  const add = useCartStore((s) => s.add);
  const openBag = useUiStore((s) => s.setBagOpen);
  const items = look.products.slice(0, SPOTS.length);
  if (items.length === 0) return null;
  const addable = items.filter((p) => p.quickAddVariantId !== null);
  const total = items.reduce((s, p) => s + p.price, 0);
  const title = splitScript(look.title);

  const addOne = (variantId: string | null) => {
    if (!variantId) return;
    add(variantId, 1);
    openBag(true);
  };

  return (
    <section
      aria-labelledby="look-title"
      className="reveal page-x grid items-center gap-6 pt-10 lg:grid-cols-[7fr_5fr] lg:gap-12 lg:pt-24"
    >
      <div className="relative aspect-[6/5] overflow-hidden rounded-[24px]">
        {look.heroImage ? (
          <Image
            src={look.heroImage}
            alt=""
            fill
            sizes="(min-width: 1024px) 55vw, 100vw"
            className="object-cover"
          />
        ) : (
          <Placeholder tone="t2" className="absolute inset-0" label="look photo" />
        )}
        {items.map((p, i) => {
          const spot = SPOTS[i] ?? SPOTS[0];
          const on = active === i;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setActive(i);
              }}
              aria-pressed={on}
              aria-label={`Show piece ${i + 1}: ${p.name}`}
              className={cn(
                'absolute z-[3] -m-[22px] flex size-11 items-center justify-center rounded-full border-2 border-paper text-[12px] font-semibold',
                on ? 'bg-ink text-paper' : 'pulse bg-paper text-ink',
              )}
              style={{ left: spot.x, top: spot.y }}
            >
              {i + 1}
            </button>
          );
        })}
      </div>

      <div>
        <div className="eyebrow">shop the look</div>
        <h2 id="look-title" className="h2">
          {title.plain}
          <span className="script text-[40px] lg:text-[60px]">{title.script}</span>
        </h2>
        <ol className="m-0 mt-[26px] list-none border-t border-line p-0">
          {items.map((p, i) => (
            <li
              key={p.id}
              className={cn(
                'flex items-center gap-4 rounded-[12px] border-b border-line px-3 py-3.5 transition-colors duration-200',
                active === i && 'bg-blush',
              )}
            >
              <span
                aria-hidden
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-ink text-[12px] text-paper"
              >
                {i + 1}
              </span>
              <span className="relative block h-[74px] w-[60px] shrink-0 overflow-hidden rounded-[30px_30px_6px_6px]">
                {p.images[0] ? (
                  <Image src={p.images[0]} alt="" fill sizes="60px" className="object-cover" />
                ) : (
                  <Placeholder tone={toneFor(p.id)} className="absolute inset-0" />
                )}
              </span>
              <div className="flex-1">
                <Link href={`/products/${p.slug}`} className="text-[15px]">
                  {p.name}
                </Link>
                <div className="price mt-0.5 text-[15px]">{formatINR(p.price)}</div>
              </div>
              {p.quickAddVariantId ? (
                <button
                  type="button"
                  className="btn btn-line btn-sm btn-icon"
                  aria-label={`Add ${p.name} to bag`}
                  onClick={() => {
                    addOne(p.quickAddVariantId);
                  }}
                >
                  <Plus aria-hidden size={20} strokeWidth={1.6} />
                </button>
              ) : (
                <Link href={`/products/${p.slug}`} className="btn btn-line btn-sm">
                  choose
                </Link>
              )}
            </li>
          ))}
        </ol>
        <div className="mt-[22px] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="muted text-[13px]">complete look</div>
            <div className="price text-[22px]">{formatINR(total)}</div>
          </div>
          {addable.length > 0 ? (
            <button
              type="button"
              className="btn btn-dark"
              onClick={() => {
                for (const p of addable) if (p.quickAddVariantId) add(p.quickAddVariantId, 1);
                openBag(true);
              }}
            >
              add {addable.length === items.length ? `all ${items.length}` : addable.length} to bag
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
