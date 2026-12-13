'use client';

import { formatINR, MINUS, type PaymentMethod, type QuoteResponse } from '@bb/shared';
import { ChevronDown } from 'lucide-react';
import Image from '@/components/ui/Image';
import { useState, type ReactNode } from 'react';
import { Placeholder } from '@/components/brand/Placeholder';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Textarea } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';

export const GIFT_NOTE_MAX = 160;

function Row({
  label,
  value,
  tone,
}: {
  label: ReactNode;
  value: ReactNode;
  tone?: 'sage' | 'rose';
}) {
  return (
    <div
      className={cn(
        'flex justify-between gap-3',
        tone === 'sage' && 'text-sage',
        tone === 'rose' && 'text-rose',
      )}
    >
      <span>{label}</span>
      <span className="price font-medium">{value}</span>
    </div>
  );
}

export interface SummaryProps {
  quote: QuoteResponse | null;
  method: PaymentMethod;
  total: number | null;
  /** Fix-it actions for line problems (index = position in the bag). */
  /** `box` = the index is a gift box's (problems in built boxes). */
  onRemoveLine: (index: number, box: boolean) => void;
  onSetQuantity: (index: number, quantity: number) => void;
  coupon: {
    input: string;
    onInput: (v: string) => void;
    onApply: () => void;
    onRemove: () => void;
    error: string | null;
    applied: boolean;
  };
  giftWrap: {
    checked: boolean;
    onChange: (v: boolean) => void;
    note: string;
    onNote: (v: string) => void;
    noteError: string | undefined;
    fee: number;
  };
  cta: { label: string; disabled: boolean; busy: boolean; note: string | null };
}

/** The summary panel on blush (section 5.5); on mobile it folds into a bar at the top. */
export function OrderSummary({
  quote,
  method,
  total,
  onRemoveLine,
  onSetQuantity,
  coupon,
  giftWrap,
  cta,
}: SummaryProps) {
  const [open, setOpen] = useState(false);
  const couponResult = quote?.coupon ?? null;
  return (
    <aside
      aria-label="Order summary"
      className="order-first flex flex-col gap-4 rounded-[24px] bg-blush p-5 lg:sticky lg:top-6 lg:order-none lg:rounded-[28px] lg:p-[26px]"
    >
      <button
        type="button"
        className="flex min-h-11 items-center justify-between border-0 bg-transparent p-0 text-left text-[15px] lg:hidden"
        aria-expanded={open}
        aria-controls="summary-panel"
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        <span>
          {open ? 'hide' : 'show'} order summary
          {total !== null ? <b className="price ml-1.5">· {formatINR(total)}</b> : null}
        </span>
        <ChevronDown
          aria-hidden
          size={18}
          strokeWidth={1.6}
          className={cn('transition-transform duration-200', open && 'rotate-180')}
        />
      </button>

      <div id="summary-panel" className={cn('flex-col gap-4', open ? 'flex' : 'hidden lg:flex')}>
        <h2 className="m-0 hidden text-[20px] font-normal tracking-[0.04em] lg:block">
          order summary
        </h2>

        {quote?.problems.length ? (
          <ul className="m-0 flex list-none flex-col gap-2 p-0" role="alert">
            {quote.problems.map((p) => (
              <li
                key={`${p.box ? 'box' : 'line'}-${p.index}-${p.code}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-paper px-3.5 py-2.5 text-[13px] text-rose"
              >
                <span>{p.message}</span>
                {p.code === 'insufficient_stock' && p.available && !p.box ? (
                  <button
                    type="button"
                    className="min-h-6 border-0 bg-transparent p-0 text-ink underline"
                    onClick={() => {
                      onSetQuantity(p.index, p.available ?? 1);
                    }}
                  >
                    keep {p.available}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="min-h-6 border-0 bg-transparent p-0 text-ink underline"
                    onClick={() => {
                      onRemoveLine(p.index, p.box === true);
                    }}
                  >
                    {p.box ? 'remove box' : 'remove'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : null}

        {quote ? (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {quote.lines.map((l) => (
              <li key={`${l.index}`} className="flex items-center gap-3">
                <span className="relative block h-[70px] w-[58px] shrink-0 overflow-hidden rounded-[29px_29px_6px_6px]">
                  {l.image ? (
                    <Image src={l.image} alt="" fill sizes="58px" className="object-cover" />
                  ) : (
                    <Placeholder tone="blush" className="absolute inset-0" />
                  )}
                </span>
                <div className="min-w-0 flex-1 text-[14px]">
                  {l.productName}
                  <div className="text-[12px] text-cocoa-700">
                    {[
                      l.variantName !== 'default' ? l.variantName : null,
                      l.personalisation ? `“${l.personalisation.text}”` : null,
                      `qty ${l.quantity}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <span className="price text-[14px]">{formatINR(l.lineTotal)}</span>
              </li>
            ))}
            {quote.boxes.map((b) => (
              <li key={`box-${b.index}`} className="flex items-start gap-3">
                <span
                  aria-hidden
                  className="flex h-[70px] w-[58px] shrink-0 items-center justify-center rounded-[29px_29px_6px_6px] bg-paper text-[22px] text-rosegold"
                >
                  ♡
                </span>
                <div className="min-w-0 flex-1 text-[14px]">
                  {b.boxName}
                  <div className="text-[12px] text-cocoa-700">
                    {b.items.map((i) => i.productName).join(', ')}
                  </div>
                  <div className="text-[12px] text-cocoa-700">
                    {b.wrapName} ribbon
                    {b.noteTo ? ` · note for ${b.noteTo}` : ''}
                  </div>
                  {b.saving > 0 ? (
                    <div className="text-[12px] text-sage">
                      box saving {b.savingPercent}%: {MINUS}
                      {formatINR(b.saving)}
                    </div>
                  ) : null}
                </div>
                <span className="price text-[14px]">{formatINR(b.total)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div aria-hidden className="flex flex-col gap-3">
            <Skeleton className="h-[70px] w-full rounded-[16px]" />
            <Skeleton className="h-[70px] w-full rounded-[16px]" />
          </div>
        )}

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            coupon.onApply();
          }}
        >
          <label htmlFor="co-coupon" className="sr-only">
            Coupon code
          </label>
          <input
            id="co-coupon"
            autoCapitalize="characters"
            enterKeyHint="go"
            className="input h-11 flex-1 text-[14px] uppercase"
            placeholder="coupon code"
            autoComplete="off"
            value={coupon.input}
            aria-invalid={coupon.error ? true : undefined}
            aria-describedby="co-coupon-status"
            onChange={(e) => {
              coupon.onInput(e.target.value);
            }}
          />
          {coupon.applied ? (
            <Button type="button" variant="line" size="sm" onClick={coupon.onRemove}>
              remove
            </Button>
          ) : (
            <Button type="submit" variant="line" size="sm">
              apply
            </Button>
          )}
        </form>
        <div id="co-coupon-status" aria-live="polite" className="-mt-2 text-[13px]">
          {coupon.error ? (
            <span className="text-rose">{coupon.error}</span>
          ) : couponResult?.status === 'applied' ? (
            <span className="text-sage">✓ {couponResult.message}</span>
          ) : couponResult?.status === 'rejected' ? (
            <span className="text-rose">{couponResult.message}</span>
          ) : null}
        </div>

        <div className="rounded-[14px] border border-rosegold bg-paper px-3.5 py-3">
          <Checkbox
            checked={giftWrap.checked}
            onCheckedChange={giftWrap.onChange}
            label="make it a gift: box, ribbon & note"
            aside={giftWrap.fee > 0 ? formatINR(giftWrap.fee) : 'free'}
          />
          {giftWrap.checked ? (
            <Textarea
              id="co-gift-note"
              label="gift note (optional)"
              className="hand mt-1 min-h-[88px] rounded-[18px] py-3 text-[20px]"
              maxLength={GIFT_NOTE_MAX}
              value={giftWrap.note}
              error={giftWrap.noteError}
              hint={`${giftWrap.note.length} / ${GIFT_NOTE_MAX}, handwritten on the card`}
              placeholder="happy birthday, bestie ♡"
              onChange={(e) => {
                giftWrap.onNote(e.target.value);
              }}
              wrapperClassName="mt-3"
            />
          ) : null}
        </div>

        {quote ? (
          <div className="flex flex-col gap-[7px] border-t border-line pt-3 text-[14px]">
            <Row label="subtotal" value={formatINR(quote.subtotal)} />
            {quote.giftWrapFee > 0 ? (
              <Row label="gift wrap & note" value={formatINR(quote.giftWrapFee)} />
            ) : null}
            <Row
              label="shipping"
              value={quote.shippingFee === 0 ? 'free' : formatINR(quote.shippingFee)}
              {...(quote.shippingFee === 0 ? { tone: 'sage' as const } : {})}
            />
            {quote.shippingFee > 0 && quote.freeShippingRemaining > 0 ? (
              <p className="m-0 text-[12px] text-cocoa-700">
                add {formatINR(quote.freeShippingRemaining)} more for free shipping
              </p>
            ) : null}
            {quote.couponDiscount > 0 && couponResult?.status === 'applied' ? (
              <Row
                label={couponResult.code}
                value={`${MINUS}${formatINR(quote.couponDiscount)}`}
                tone="sage"
              />
            ) : null}
            {method === 'online' && quote.online.prepaidDiscount > 0 ? (
              <Row
                label="prepaid saving"
                value={`${MINUS}${formatINR(quote.online.prepaidDiscount)}`}
                tone="sage"
              />
            ) : null}
            {method === 'cod' && quote.cod.fee > 0 ? (
              <Row
                label="cash on delivery fee"
                value={`+${formatINR(quote.cod.fee)}`}
                tone="rose"
              />
            ) : null}
            <div className="mt-1 flex justify-between border-t border-line pt-2.5 text-[20px]">
              <b className="font-medium">total</b>
              <b key={total ?? 0} className="price pop font-semibold" aria-live="polite">
                {total !== null ? formatINR(total) : ''}
              </b>
            </div>
          </div>
        ) : null}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2 border-t border-line bg-paper px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:static lg:border-0 lg:bg-transparent lg:p-0">
        <Button
          type="submit"
          form="checkout-form"
          variant="dark"
          fullWidth
          disabled={cta.disabled || cta.busy}
          className="h-14"
        >
          {cta.busy ? 'just a moment…' : cta.label}
        </Button>
        {cta.note ? <p className="m-0 text-center text-[12px] text-cocoa-700">{cta.note}</p> : null}
      </div>
    </aside>
  );
}
