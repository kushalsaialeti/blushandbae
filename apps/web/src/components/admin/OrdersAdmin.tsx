'use client';

import { ORDER_STATUSES, formatINR, statusLabel, type AdminOrderRow, type Paged } from '@bb/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Input } from '@/components/ui/Field';
import { Select } from '@/components/ui/Select';
import { orderTone, when } from './Dashboard';
import {
  AdminPage,
  Empty,
  ErrorNote,
  Loading,
  Pager,
  StatusPill,
  Table,
  Td,
  useAdminData,
} from './ui';

const LIMIT = 25;

/** /admin/orders: search, filter by status, method and payment status; pages of 25. */
export function OrdersAdmin() {
  const router = useRouter();
  const params = useSearchParams();
  const status = params.get('status') ?? '';
  const method = params.get('method') ?? '';
  const paymentStatus = params.get('paymentStatus') ?? '';
  const page = Number(params.get('page') ?? '1') || 1;
  const [q, setQ] = useState(params.get('q') ?? '');

  const query = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (status) query.set('status', status);
  if (method) query.set('method', method);
  if (paymentStatus) query.set('paymentStatus', paymentStatus);
  if (params.get('q')) query.set('q', params.get('q') ?? '');
  const { data, error } = useAdminData<Paged<AdminOrderRow>>(`/admin/orders?${query.toString()}`);

  const go = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in patch)) next.delete('page');
    router.replace(`/admin/orders?${next.toString()}`);
  };

  return (
    <AdminPage title="orders">
      <div className="grid gap-3 md:grid-cols-2 md:items-end xl:grid-cols-[2fr_1fr_1fr_1fr]">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q: q.trim() });
          }}
        >
          <Input
            id="orders-q"
            label="search"
            placeholder="order number, name, phone or email"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
            }}
          />
        </form>
        <Select
          label="status"
          value={status || 'all'}
          onValueChange={(v) => {
            go({ status: v === 'all' ? '' : v });
          }}
          options={[
            { value: 'all', label: 'all statuses' },
            ...ORDER_STATUSES.map((s) => ({ value: s, label: statusLabel(s) })),
          ]}
        />
        <Select
          label="payment"
          value={method || 'all'}
          onValueChange={(v) => {
            go({ method: v === 'all' ? '' : v });
          }}
          options={[
            { value: 'all', label: 'online + COD' },
            { value: 'online', label: 'online' },
            { value: 'cod', label: 'cash on delivery' },
          ]}
        />
        <Select
          label="paid?"
          value={paymentStatus || 'all'}
          onValueChange={(v) => {
            go({ paymentStatus: v === 'all' ? '' : v });
          }}
          options={[
            { value: 'all', label: 'any' },
            { value: 'pending', label: 'pending' },
            { value: 'paid', label: 'paid' },
            { value: 'failed', label: 'failed' },
            { value: 'refunded', label: 'refunded' },
          ]}
        />
      </div>
      <ErrorNote message={error} />
      {!data ? (
        <Loading />
      ) : data.items.length === 0 ? (
        <Empty>No orders match.</Empty>
      ) : (
        <>
          <p className="muted m-0 text-[13px]" aria-live="polite">
            {data.total} {data.total === 1 ? 'order' : 'orders'}
          </p>
          <Table label="Orders" head={['order', 'customer', 'items', 'status', 'payment', 'total']}>
            {data.items.map((o) => (
              <tr key={o.id}>
                <Td>
                  <Link href={`/admin/orders/${o.id}`} className="font-medium underline">
                    {o.number}
                  </Link>
                  <span className="block text-[12px] text-cocoa-700">{when(o.createdAt)}</span>
                </Td>
                <Td>
                  {o.customerName}
                  <span className="block text-[12px] text-cocoa-700">{o.phone}</span>
                </Td>
                <Td>{o.itemCount}</Td>
                <Td>
                  <StatusPill tone={orderTone(o.status)}>{statusLabel(o.status)}</StatusPill>
                </Td>
                <Td>
                  {o.paymentMethod === 'cod' ? 'COD' : 'online'} · {o.paymentStatus}
                </Td>
                <Td className="price">{formatINR(o.total)}</Td>
              </tr>
            ))}
          </Table>
          <Pager
            page={page}
            limit={LIMIT}
            total={data.total}
            onPage={(p) => {
              go({ page: String(p) });
            }}
          />
        </>
      )}
    </AdminPage>
  );
}
