'use client';

import { formatINR, type StorefrontSettings } from '@bb/shared';
import Image from '@/components/ui/Image';
import Link from 'next/link';
import { Placeholder } from '@/components/brand/Placeholder';
import { ScriptWord } from '@/components/brand/ScriptWord';
import { FreeShippingBar } from '@/components/layout/BagDrawer';
import { buttonClass } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Skeleton } from '@/components/ui/Skeleton';
import { toast } from '@/components/ui/Toast';
import { useBagView } from '@/lib/bag-view';
import { useCartStore } from '@/lib/cart';
import { useUiStore } from '@/lib/ui';
import { toggleWishlist } from '@/lib/session';
import { useWishlistStore } from '@/lib/wishlist';

/** The bag page (section 3): lines, quantity, remove, move to wishlist, progress, subtotal. */
export function BagPageView({ settings }: { settings: StorefrontSettings }) {
  const hydrated = useUiStore((s) => s.hydrated);
  const view = useBagView();
  const setQuantity = useCartStore((s) => s.setQuantity);
  const remove = useCartStore((s) => s.remove);
  const giftWrap = useCartStore((s) => s.giftWrap);
  const setGiftWrap = useCartStore((s) => s.setGiftWrap);
  const wished = useWishlistStore((s) => s.productIds);
  const count = view.lines.reduce((n, l) => n + l.quantity, 0);

  const heading = (
    <h1 className="m-0 text-[36px] font-light tracking-[0.05em] text-cocoa lg:text-[48px]">
      your <ScriptWord headingSize={48}>bag</ScriptWord>
      {hydrated && count > 0 ? (
        <span className="ml-2 text-[16px] tracking-normal text-cocoa-700">
          ({count} {count === 1 ? 'piece' : 'pieces'})
        </span>
      ) : null}
    </h1>
  );

  if (!hydrated || (view.loading && view.lines.length === 0)) {
    return (
      <div className="page-x py-8 lg:py-12" aria-busy="true">
        {heading}
        <p className="sr-only" role="status">
          Loading your bag
        </p>
        <div className="mt-6 flex flex-col gap-4" aria-hidden>
          <Skeleton className="h-28 w-full rounded-[18px]" />
          <Skeleton className="h-28 w-full rounded-[18px]" />
        </div>
      </div>
    );
  }

  if (view.lines.length === 0 && view.unavailable.length === 0) {
    return (
      <div className="page-x flex flex-col items-center gap-4 py-20 text-center">
        <h1 className="m-0 text-[34px] font-light tracking-[0.05em] text-cocoa">
          your bag is <ScriptWord headingSize={34}>empty</ScriptWord>
        </h1>
        <p className="muted m-0 text-[15px]">Little things are waiting for you.</p>
        <Link href="/shop?sort=newest" className={buttonClass({ variant: 'dark' })}>
          shop new in
        </Link>
      </div>
    );
  }

  return (
    <div className="page-x grid grid-cols-[minmax(0,1fr)] items-start gap-8 py-8 lg:grid-cols-[1fr_400px] lg:gap-12 lg:py-12">
      <div>
        {heading}
        {view.unavailable.length ? (
          <div
            role="alert"
            className="mt-5 rounded-[16px] bg-blush px-4 py-3 text-[14px] text-rose"
          >
            {view.unavailable.length === 1
              ? 'One piece in your bag is no longer available.'
              : `${view.unavailable.length} pieces in your bag are no longer available.`}{' '}
            <button
              type="button"
              className="min-h-6 border-0 bg-transparent p-0 text-ink underline"
              onClick={() => {
                for (const l of view.unavailable) remove(l.key);
              }}
            >
              remove {view.unavailable.length === 1 ? 'it' : 'them'}
            </button>
          </div>
        ) : null}
        <ul className="m-0 mt-5 flex list-none flex-col p-0">
          {view.lines.map((line) => {
            const max = line.maxQuantity ?? 10;
            const productId = line.productId;
            return (
              <li key={line.id} className="flex gap-4 border-b border-line py-5">
                <span className="relative block h-[120px] w-24 shrink-0 overflow-hidden rounded-[48px_48px_10px_10px]">
                  {line.image ? (
                    <Image src={line.image} alt="" fill sizes="96px" className="object-cover" />
                  ) : (
                    <Placeholder tone="blush" className="absolute inset-0" />
                  )}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex justify-between gap-3">
                    {line.href ? (
                      <Link href={line.href} className="text-[16px]">
                        {line.name}
                      </Link>
                    ) : (
                      <span className="text-[16px]">{line.name}</span>
                    )}
                    <span className="price text-[16px]">{formatINR(line.lineTotal)}</span>
                  </div>
                  {line.meta ? <span className="muted text-[13px]">{line.meta}</span> : null}
                  <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2">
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
                            setQuantity(line.id, line.quantity - 1);
                          }}
                        >
                          −
                        </button>
                        <span
                          className="w-6 text-center text-[14px] font-semibold"
                          aria-live="polite"
                        >
                          <span className="sr-only">Quantity </span>
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          className="ico"
                          aria-label={`Increase quantity of ${line.name}`}
                          disabled={line.quantity >= max}
                          onClick={() => {
                            setQuantity(line.id, line.quantity + 1);
                          }}
                        >
                          +
                        </button>
                      </div>
                    )}
                    {productId ? (
                      <button
                        type="button"
                        className="tap-44 min-h-6 border-0 bg-transparent p-0 text-[13px] underline underline-offset-2"
                        aria-label={`Move ${line.name} to wishlist`}
                        onClick={() => {
                          if (!wished.includes(productId)) void toggleWishlist(productId);
                          remove(line.id);
                          toast(`${line.name} moved to your wishlist`, {
                            label: 'view wishlist',
                            href: '/wishlist',
                          });
                        }}
                      >
                        move to wishlist
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="tap-44 min-h-6 border-0 bg-transparent p-0 text-[13px] text-rose underline underline-offset-2"
                      aria-label={`Remove ${line.name}`}
                      onClick={() => {
                        remove(line.id);
                      }}
                    >
                      remove
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <aside
        aria-label="Bag summary"
        className="flex flex-col gap-4 rounded-[24px] bg-blush lg:sticky lg:top-28"
      >
        <FreeShippingBar subtotal={view.subtotal} threshold={settings.freeShippingThreshold} />
        <div className="flex flex-col gap-4 px-6 pb-6">
          <div className="rounded-[14px] border border-rosegold bg-paper px-3.5 py-3">
            <Checkbox
              checked={giftWrap}
              onCheckedChange={setGiftWrap}
              label="make it a gift: box, ribbon & note"
              aside={settings.giftWrapFee > 0 ? formatINR(settings.giftWrapFee) : 'free'}
            />
          </div>
          <div className="flex justify-between text-[17px]">
            <span>subtotal</span>
            <b className="price" aria-live="polite">
              {formatINR(view.subtotal)}
            </b>
          </div>
          <p className="muted m-0 text-[13px]">
            Shipping, coupons and payment savings are worked out at checkout.
          </p>
          <Link href="/checkout" className={buttonClass({ variant: 'dark', fullWidth: true })}>
            checkout securely
          </Link>
        </div>
      </aside>
    </div>
  );
}
