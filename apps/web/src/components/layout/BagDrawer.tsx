'use client';

import { formatINR, type Paise } from '@bb/shared';
import Image from '@/components/ui/Image';
import Link from 'next/link';
import { Placeholder, toneFor } from '@/components/brand/Placeholder';
import { ScriptWord } from '@/components/brand/ScriptWord';
import { buttonClass } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Drawer } from '@/components/ui/Overlay';
import { cn } from '@/lib/cn';

export interface BagLine {
  id: string;
  name: string;
  /** Variant, personalisation, box contents… ("blush pink · “ananya” script"). */
  meta?: string;
  quantity: number;
  lineTotal: Paise;
  image?: string | null;
  /** Highest quantity allowed (stock / per-line cap). */
  maxQuantity?: number;
  href?: string;
  /** For "move to wishlist" on the bag page. */
  productId?: string;
  /** A built gift box: always one, no quantity stepper. */
  fixedQuantity?: boolean;
}

export interface BagDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lines: readonly BagLine[];
  subtotal: Paise;
  freeShippingThreshold: Paise;
  onQuantityChange: (lineId: string, quantity: number) => void;
  onRemove: (lineId: string) => void;
  giftWrap?: { checked: boolean; fee: Paise; onChange: (checked: boolean) => void } | undefined;
  /** Small trust line under the button, e.g. "UPI · cards · wallets · pay online & save ₹50". */
  paymentNote?: string;
  /** null hides the link (until the page exists). */
  checkoutHref?: string | null;
  bagHref?: string | null;
}

export function FreeShippingBar({ subtotal, threshold }: { subtotal: Paise; threshold: Paise }) {
  const remaining = Math.max(0, threshold - subtotal);
  const done = remaining === 0;
  const ratio = threshold > 0 ? Math.min(1, subtotal / threshold) : 1;
  return (
    <div className="bg-blush px-6 py-[18px]">
      <p className="m-0 text-[14px]" aria-live="polite">
        {done ? (
          <>
            <span aria-hidden className="pop inline-block text-heart">
              ♡
            </span>{' '}
            yay, free shipping unlocked
          </>
        ) : (
          <>you’re {formatINR(remaining)} away from free shipping ♡</>
        )}
      </p>
      <div
        className="bar-track mt-2.5"
        role="progressbar"
        aria-label="Progress to free shipping"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(ratio * 100)}
      >
        <div className={cn('bar-fill', done && 'done')} style={{ transform: `scaleX(${ratio})` }} />
      </div>
    </div>
  );
}

/**
 * Right drawer (440 px) opened on add-to-bag from anywhere: free-shipping bar, lines with
 * quantity and remove, gift-wrap checkbox, subtotal, "checkout securely" and "view bag".
 */
export function BagDrawer({
  open,
  onOpenChange,
  lines,
  subtotal,
  freeShippingThreshold,
  onQuantityChange,
  onRemove,
  giftWrap,
  paymentNote,
  checkoutHref = null,
  bagHref = null,
}: BagDrawerProps) {
  const count = lines.reduce((n, l) => n + l.quantity, 0);
  const close = () => {
    onOpenChange(false);
  };
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title="your bag"
      header={
        <>
          your bag <span className="text-[15px] text-cocoa-700">({count})</span>
        </>
      }
    >
      {lines.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
          <p className="m-0 text-[30px] font-light tracking-[0.05em] text-cocoa">
            your bag is <ScriptWord headingSize={30}>empty</ScriptWord>
          </p>
          <p className="muted m-0 text-[15px]">Little things are waiting for you.</p>
          <Link
            href="/shop?sort=newest"
            onClick={close}
            className={buttonClass({ variant: 'dark' })}
          >
            shop new in
          </Link>
        </div>
      ) : (
        <>
          <FreeShippingBar subtotal={subtotal} threshold={freeShippingThreshold} />
          <ul className="m-0 flex-1 list-none overflow-y-auto px-6 py-1.5">
            {lines.map((line) => {
              const max = line.maxQuantity ?? 10;
              return (
                <li
                  key={line.id}
                  className="rise flex gap-3.5 border-b border-line py-4 [animation-duration:0.32s]"
                >
                  <span className="relative block h-24 w-[76px] shrink-0 overflow-hidden rounded-[38px_38px_8px_8px]">
                    {line.image ? (
                      <Image src={line.image} alt="" fill sizes="76px" className="object-cover" />
                    ) : (
                      <Placeholder tone={toneFor(line.id)} className="absolute inset-0" />
                    )}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    {line.href ? (
                      <Link href={line.href} onClick={close} className="text-[14px]">
                        {line.name}
                      </Link>
                    ) : (
                      <span className="text-[14px]">{line.name}</span>
                    )}
                    {line.meta ? <span className="muted text-[13px]">{line.meta}</span> : null}
                    <div className="mt-auto flex items-center justify-between gap-2">
                      {line.fixedQuantity ? (
                        <span className="muted text-[13px]">1 box</span>
                      ) : (
                        <div className="flex items-center rounded-pill border border-line">
                          <button
                            type="button"
                            className="ico"
                            aria-label={`Decrease quantity of ${line.name}`}
                            disabled={line.quantity <= 1}
                            onClick={() => {
                              onQuantityChange(line.id, line.quantity - 1);
                            }}
                          >
                            −
                          </button>
                          <span
                            className="w-6 text-center text-[14px] font-semibold"
                            aria-label={`Quantity ${line.quantity}`}
                          >
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            className="ico"
                            aria-label={`Increase quantity of ${line.name}`}
                            disabled={line.quantity >= max}
                            onClick={() => {
                              onQuantityChange(line.id, line.quantity + 1);
                            }}
                          >
                            +
                          </button>
                        </div>
                      )}
                      <span className="price text-[15px]">{formatINR(line.lineTotal)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onRemove(line.id);
                      }}
                      className="tap-44 w-fit border-0 bg-transparent p-0 py-1 text-[13px] text-rose underline underline-offset-2"
                      aria-label={`Remove ${line.name}`}
                    >
                      remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-col gap-3 border-t border-line px-6 pt-[18px] pb-6">
            {giftWrap ? (
              <div className="rounded-[14px] border border-rosegold px-3.5 py-3">
                <Checkbox
                  checked={giftWrap.checked}
                  onCheckedChange={giftWrap.onChange}
                  label="make it a gift: box, ribbon & note"
                  aside={formatINR(giftWrap.fee)}
                />
              </div>
            ) : null}
            <div className="flex justify-between text-[16px]">
              <span>subtotal</span>
              <b className="price">{formatINR(subtotal)}</b>
            </div>
            {checkoutHref ? (
              <Link
                href={checkoutHref}
                onClick={close}
                className={buttonClass({ variant: 'dark', fullWidth: true })}
              >
                checkout securely
              </Link>
            ) : null}
            {bagHref ? (
              <Link
                href={bagHref}
                onClick={close}
                className="flex min-h-11 items-center justify-center text-[14px] underline underline-offset-2"
              >
                view bag
              </Link>
            ) : null}
            {paymentNote ? (
              <p className="muted m-0 text-center text-[12px]">{paymentNote}</p>
            ) : null}
          </div>
        </>
      )}
    </Drawer>
  );
}
