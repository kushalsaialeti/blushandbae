'use client';

import { formatINR, statusLabel, type AccountOrderSummary, type Paged } from '@bb/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { buttonClass, Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { api, ClientApiError } from '@/lib/api';
import { cn } from '@/lib/cn';

const LIMIT = 10;

export function orderDate(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso));
}

/** Status chip: sage when it's good news, rose when it stopped. */
export function StatusChip({ status }: { status: AccountOrderSummary['status'] }) {
  const tone =
    status === 'delivered' || status === 'shipped'
      ? 'text-sage'
      : status === 'cancelled' || status === 'rto'
        ? 'text-rose'
        : 'text-ink';
  return <span className={cn('badge bg-blush', tone)}>{statusLabel(status)}</span>;
}

/** /account: order list with status chips (section 3), newest first. */
export function OrdersList() {
  const [orders, setOrders] = useState<AccountOrderSummary[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .get<Paged<AccountOrderSummary>>(`/me/orders?page=${page}&limit=${LIMIT}`)
      .then((r) => {
        if (!live) return;
        setOrders((prev) => (page === 1 ? r.items : [...(prev ?? []), ...r.items]));
        setTotal(r.total);
      })
      .catch((err: unknown) => {
        if (live)
          setError(err instanceof ClientApiError ? err.message : 'Couldn’t load your orders.');
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [page]);

  if (error) {
    return (
      <p role="alert" className="m-0 text-rose">
        {error}
      </p>
    );
  }
  if (!orders) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <Skeleton className="h-24 w-full rounded-[20px]" />
        <Skeleton className="h-24 w-full rounded-[20px]" />
      </div>
    );
  }
  if (orders.length === 0) {
    return (
      <section aria-labelledby="orders-title" className="flex flex-col items-start gap-4">
        <h2 id="orders-title" className="m-0 text-[22px] font-normal">
          your orders
        </h2>
        <p className="muted m-0">No orders yet. Your little things will show up here.</p>
        <Link href="/shop?sort=newest" className={buttonClass({ variant: 'dark' })}>
          shop new in
        </Link>
      </section>
    );
  }
  return (
    <section aria-labelledby="orders-title">
      <h2 id="orders-title" className="m-0 text-[22px] font-normal">
        your orders
      </h2>
      <ul className="m-0 mt-4 flex list-none flex-col gap-3 p-0">
        {orders.map((o) => (
          <li key={o.number}>
            <Link
              href={`/account/orders/${o.number}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-line bg-paper p-5 transition-colors hover:border-ink"
            >
              <span className="flex flex-col gap-1">
                <span className="text-[16px] font-medium">#{o.number}</span>
                <span className="text-[13px] text-cocoa-700">
                  {orderDate(o.createdAt)} · {o.itemCount} {o.itemCount === 1 ? 'piece' : 'pieces'}
                </span>
                <span className="text-[13px] text-cocoa-700">
                  {o.preview.join(', ')}
                  {o.itemCount > o.preview.length ? '…' : ''}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <StatusChip status={o.status} />
                <span className="price text-[16px]">{formatINR(o.total)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {orders.length < total ? (
        <Button
          variant="line"
          className="mt-5"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setPage((p) => p + 1);
          }}
        >
          {busy ? 'loading…' : 'show more orders'}
        </Button>
      ) : null}
    </section>
  );
}
