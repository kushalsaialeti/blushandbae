'use client';

import { formatINR, MINUS, type AccountOrderDetail, type ReviewableItem } from '@bb/shared';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { OrderTimeline, statusLine } from '@/components/checkout/OrderTimeline';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { api, ClientApiError } from '@/lib/api';
import { orderDate, StatusChip } from './OrdersList';
import { ReviewForm } from './ReviewForm';

function Row({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className={`flex justify-between gap-3 ${tone ?? ''}`}>
      <span>{label}</span>
      <span className="price font-medium">{value}</span>
    </div>
  );
}

/** /account/orders/[number]: timeline, courier/AWB, items, totals, "write a review". */
export function AccountOrder({ number }: { number: string }) {
  const [data, setData] = useState<AccountOrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<ReviewableItem | null>(null);
  const [thanks, setThanks] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api
      .get<AccountOrderDetail>(`/me/orders/${encodeURIComponent(number)}`)
      .then((d) => {
        if (live) setData(d);
      })
      .catch((err: unknown) => {
        if (live)
          setError(err instanceof ClientApiError ? err.message : 'Couldn’t load this order.');
      });
    return () => {
      live = false;
    };
  }, [number]);

  if (error) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="m-0 text-rose">
          {error}
        </p>
        <Link href="/account" className="underline">
          back to your orders
        </Link>
      </div>
    );
  }
  if (!data) return <Skeleton className="h-64 w-full rounded-[20px]" />;

  const o = data.order;
  const f = o.full;
  return (
    <article aria-labelledby="order-title" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/account" className="tap-44 text-[13px] text-cocoa-700 underline">
            ← your orders
          </Link>
          <h2 id="order-title" className="mt-2 mb-0 text-[24px] font-normal">
            order #{o.number}
          </h2>
          <p className="m-0 text-[13px] text-cocoa-700">placed {orderDate(o.createdAt)}</p>
        </div>
        <StatusChip status={o.status} />
      </div>

      <section aria-label="Progress" className="flex flex-col gap-3 rounded-[20px] bg-blush p-5">
        <p className="m-0 text-[15px]">{statusLine(o)}</p>
        <OrderTimeline order={o} />
        {o.courier || o.awb ? (
          <p className="m-0 text-[14px]">
            {o.courier ? `${o.courier} · ` : ''}
            {o.awb ? `tracking number ${o.awb}` : ''}
          </p>
        ) : null}
      </section>

      {thanks ? (
        <p role="status" className="m-0 rounded-[14px] bg-blush px-4 py-3 text-[14px] text-sage">
          {thanks}
        </p>
      ) : null}

      {data.reviewable.length ? (
        <section aria-labelledby="review-title-list">
          <h3 id="review-title-list" className="m-0 text-[18px] font-normal">
            how did she like it?
          </h3>
          <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
            {data.reviewable.map((item) => (
              <li
                key={item.orderItemId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-line px-4 py-3"
              >
                <span className="text-[14px]">
                  {item.productSlug ? (
                    <Link href={`/products/${item.productSlug}`}>{item.productName}</Link>
                  ) : (
                    item.productName
                  )}
                  {item.variantName !== 'default' ? (
                    <span className="text-cocoa-700"> · {item.variantName}</span>
                  ) : null}
                </span>
                {item.review ? (
                  <span className="text-[13px] text-cocoa-700">
                    {item.review.status === 'approved'
                      ? `your review is live (${item.review.rating}★)`
                      : item.review.status === 'pending'
                        ? 'review sent, waiting for approval'
                        : 'review not published'}
                  </span>
                ) : (
                  <Button
                    variant="line"
                    size="sm"
                    onClick={() => {
                      setReviewing(item);
                    }}
                  >
                    write a review<span className="sr-only">: {item.productName}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {f ? (
        <section
          aria-label="Items and totals"
          className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2"
        >
          <div className="flex flex-col gap-3 text-[14px]">
            {f.items.map((i, k) => (
              <div key={k} className="flex justify-between gap-3">
                <span>
                  {i.productName}
                  <span className="text-cocoa-700">
                    {i.variantName !== 'default' ? ` · ${i.variantName}` : ''} · qty {i.quantity}
                    {i.personalisation ? ` · “${i.personalisation.text}”` : ''}
                  </span>
                </span>
                <span className="price">{formatINR(i.lineTotal)}</span>
              </div>
            ))}
            {f.boxes.map((b, k) => (
              <div key={`b${k}`} className="rounded-[14px] bg-blush px-4 py-3">
                <b className="font-medium">{b.boxName}</b>
                <span className="text-cocoa-700"> · {b.wrapName} ribbon</span>
                <div className="text-[13px] text-cocoa-700">
                  {b.items.map((i) => i.productName).join(', ')}
                </div>
                {b.noteMessage ? (
                  <p className="hand m-0 mt-1 text-[19px]">{b.noteMessage}</p>
                ) : null}
              </div>
            ))}
            <div className="mt-2 border-t border-line pt-3 leading-[1.6]">
              <div className="eyebrow mb-1">delivering to</div>
              {f.shippingAddress.name}, {f.shippingAddress.line1}
              {f.shippingAddress.line2 ? `, ${f.shippingAddress.line2}` : ''},{' '}
              {f.shippingAddress.city}, {f.shippingAddress.state} {f.shippingAddress.pincode}
            </div>
          </div>
          <div className="flex flex-col gap-[7px] text-[14px]">
            <Row label="subtotal" value={formatINR(f.subtotal)} />
            {f.giftWrapFee > 0 ? (
              <Row label="gift wrap & note" value={formatINR(f.giftWrapFee)} />
            ) : null}
            <Row label="shipping" value={f.shippingFee === 0 ? 'free' : formatINR(f.shippingFee)} />
            {f.couponDiscount > 0 ? (
              <Row
                label={f.couponCode ?? 'coupon'}
                value={`${MINUS}${formatINR(f.couponDiscount)}`}
                tone="text-sage"
              />
            ) : null}
            {f.prepaidDiscount > 0 ? (
              <Row
                label="prepaid saving"
                value={`${MINUS}${formatINR(f.prepaidDiscount)}`}
                tone="text-sage"
              />
            ) : null}
            {f.codFee > 0 ? (
              <Row
                label="cash on delivery fee"
                value={`+${formatINR(f.codFee)}`}
                tone="text-rose"
              />
            ) : null}
            <div className="mt-1 flex justify-between border-t border-line pt-2.5 text-[18px]">
              <b className="font-medium">total</b>
              <b className="price font-semibold">{formatINR(o.total)}</b>
            </div>
          </div>
        </section>
      ) : null}

      <ReviewForm
        key={reviewing?.orderItemId ?? 'none'}
        item={reviewing}
        onClose={() => {
          setReviewing(null);
        }}
        onDone={(rating) => {
          const id = reviewing?.orderItemId;
          setReviewing(null);
          setThanks('Thank you! Your review will appear once our team has checked it.');
          setData((d) =>
            d
              ? {
                  ...d,
                  reviewable: d.reviewable.map((r) =>
                    r.orderItemId === id ? { ...r, review: { status: 'pending', rating } } : r,
                  ),
                }
              : d,
          );
        }}
      />
    </article>
  );
}
