'use client';

import {
  formatINR,
  MINUS,
  type GiftBoxOption,
  type GiftBoxPrice,
  type GiftItem,
  type GiftWrapOption,
} from '@bb/shared';
import Image from '@/components/ui/Image';
import type { RefObject } from 'react';
import { Placeholder, toneFor } from '@/components/brand/Placeholder';
import { Button } from '@/components/ui/Button';

/** Where the last picked item was tapped, so its slot can fly in from there. */
export interface FlyFrom {
  variantId: string;
  x: number;
  y: number;
}

export function nudgeLine(price: GiftBoxPrice, capacity: number): string {
  if (price.itemCount >= capacity) return 'box complete ♡ ribbon tied';
  if (price.nextTier) {
    const n = price.nextTier.itemsNeeded;
    return `add ${n} more to save ${price.nextTier.percent}% on the box`;
  }
  const left = capacity - price.itemCount;
  return `${left} ${left === 1 ? 'slot' : 'slots'} left`;
}

export interface BoxPreviewProps {
  box: GiftBoxOption | null;
  wrap: GiftWrapOption | null;
  items: GiftItem[];
  price: GiftBoxPrice | null;
  note: { to: string; from: string; message: string };
  flyFrom: RefObject<FlyFrom | null>;
  onRemove: (variantId: string) => void;
  canAdd: boolean;
  onAdd: () => void;
  /** Heading level id, unique per instance (sidebar vs sheet). */
  id: string;
}

/**
 * The open box (section 5.4, right column): filled slots, "n / cap filled", the tier nudge, the
 * note in Caveat and the price breakdown. Picked items fly in from their tile (550 ms spring);
 * the ribbon draws itself when the box is full. Reduced motion turns both into a fade.
 */
export function BoxPreview({
  box,
  wrap,
  items,
  price,
  note,
  flyFrom,
  onRemove,
  canAdd,
  onAdd,
  id,
}: BoxPreviewProps) {
  const cap = box?.capacity ?? 6;
  const complete = box !== null && items.length >= cap;
  const ribbon = wrap?.hex ?? '#C08868';
  /** Sets the fly-in start on the slot that just received the tapped item. */
  const landing = (variantId: string) => (el: HTMLElement | null) => {
    const from = flyFrom.current;
    if (!el || from?.variantId !== variantId) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--fx', `${Math.round(from.x - (r.left + r.width / 2))}px`);
    el.style.setProperty('--fy', `${Math.round(from.y - (r.top + r.height / 2))}px`);
    flyFrom.current = null;
  };

  return (
    <div className="flex flex-col gap-[18px]">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={id} className="m-0 text-[20px] font-normal tracking-[0.04em]">
          your {box?.name ?? 'box'}
        </h2>
        <span className="text-[13px] text-cocoa-700" aria-live="polite">
          {items.length} / {cap} filled
        </span>
      </div>

      <div className="relative grid grid-cols-3 gap-2.5 rounded-[18px] border border-line bg-paper p-4 shadow-[0_30px_50px_-30px_rgba(143,79,85,.55)]">
        {Array.from({ length: cap }, (_, i) => {
          const item = items[i];
          return (
            <div
              key={item?.variantId ?? `empty-${i}`}
              className={`relative aspect-square rounded-[12px] ${item ? '' : 'border-[1.5px] border-dashed border-line'}`}
            >
              {item ? (
                <button
                  type="button"
                  ref={landing(item.variantId)}
                  className="flyin absolute inset-0 overflow-hidden rounded-[12px] border-0 p-0"
                  aria-label={`Remove ${item.name} from the box`}
                  onClick={() => {
                    onRemove(item.variantId);
                  }}
                >
                  {item.image ? (
                    <Image src={item.image} alt="" fill sizes="80px" className="object-cover" />
                  ) : (
                    <Placeholder tone={toneFor(item.productId)} className="absolute inset-0" />
                  )}
                  <span className="absolute inset-x-1 bottom-1 z-[2] truncate rounded-pill bg-[rgba(255,246,244,.92)] px-1 py-0.5 text-center text-[10px] text-ink">
                    {item.name}
                  </span>
                </button>
              ) : null}
            </div>
          );
        })}
        {complete ? (
          <>
            <svg
              viewBox="0 0 300 220"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 size-full"
              aria-hidden
            >
              <path
                d="M150 0 V220"
                stroke={ribbon}
                strokeWidth="10"
                fill="none"
                className="ribbon-draw"
                style={{ strokeDasharray: 220, ['--len' as string]: 220 }}
              />
              <path
                d="M0 110 H300"
                stroke={ribbon}
                strokeWidth="10"
                fill="none"
                className="ribbon-draw"
                style={{ strokeDasharray: 300, ['--len' as string]: 300, animationDelay: '0.2s' }}
              />
            </svg>
            <span
              aria-hidden
              className="pop pointer-events-none absolute top-1/2 left-1/2 -mt-8 -ml-8 flex size-16 items-center justify-center rounded-full bg-rosegold text-[28px] text-paper [animation-delay:0.6s]"
            >
              ♡
            </span>
          </>
        ) : null}
      </div>

      {price && box ? (
        <div>
          <div
            className="bar-track"
            role="progressbar"
            aria-label="Box filled"
            aria-valuemin={0}
            aria-valuemax={cap}
            aria-valuenow={items.length}
          >
            <div
              className={`bar-fill ${complete ? 'done' : ''}`}
              style={{ transform: `scaleX(${Math.min(1, items.length / cap)})` }}
            />
          </div>
          <p className="m-0 mt-2 text-[13px] text-cocoa-700" aria-live="polite">
            {nudgeLine(price, cap)}
          </p>
        </div>
      ) : null}

      <div className="-rotate-[1.5deg] rounded-[14px] bg-paper px-4 py-3.5">
        <p className="hand m-0 text-[22px] leading-[1.25] text-cocoa-700">
          dear {note.to.trim() || 'her'},
          <br />
          {note.message.trim() || 'your note appears here…'}
          <br />— {note.from.trim() || 'you'} ♡
        </p>
      </div>

      {price && box ? (
        <dl className="m-0 flex flex-col gap-1.5 text-[14px]">
          <div className="flex justify-between">
            <dt>{box.name}</dt>
            <dd className="price m-0">{formatINR(price.boxPrice)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>items ({price.itemCount})</dt>
            <dd className="price m-0">{formatINR(price.itemsTotal)}</dd>
          </div>
          {price.wrapPrice > 0 ? (
            <div className="flex justify-between">
              <dt>{wrap?.name ?? 'ribbon'}</dt>
              <dd className="price m-0">{formatINR(price.wrapPrice)}</dd>
            </div>
          ) : null}
          {price.saving > 0 ? (
            <div className="flex justify-between text-sage">
              <dt>box bundle saving ({price.savingPercent}%)</dt>
              <dd className="price m-0">
                {MINUS}
                {formatINR(price.saving)}
              </dd>
            </div>
          ) : null}
          <div className="mt-1 flex justify-between border-t border-line pt-2.5 text-[18px]">
            <dt className="font-medium">total</dt>
            <dd key={price.total} className="price pop m-0 font-semibold" aria-live="polite">
              {formatINR(price.total)}
            </dd>
          </div>
        </dl>
      ) : null}

      <Button variant="dark" fullWidth disabled={!canAdd} onClick={onAdd}>
        add box to bag{price && canAdd ? ` · ${formatINR(price.total)}` : ''}
      </Button>
    </div>
  );
}
