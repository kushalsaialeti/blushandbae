'use client';

import { formatINR, statusLabel, type AdminDashboard, type AdminOrderRow } from '@bb/shared';
import Link from 'next/link';
import { can, useAdminSession } from '@/lib/admin-session';
import { AdminPage, ErrorNote, Loading, StatusPill, Table, Td, useAdminData } from './ui';

export function orderTone(s: AdminOrderRow['status']): 'good' | 'bad' | 'plain' {
  return s === 'delivered' || s === 'shipped'
    ? 'good'
    : s === 'cancelled' || s === 'rto'
      ? 'bad'
      : 'plain';
}

export function when(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso));
}

function Stat({ label, value, href }: { label: string; value: string; href?: string | undefined }) {
  const body = (
    <>
      <span className="block text-[13px] text-cocoa-700">{label}</span>
      <span className="mt-1 block text-[28px] font-light text-cocoa">{value}</span>
    </>
  );
  return href ? (
    <Link href={href} className="rounded-[18px] border border-line bg-paper p-5 hover:border-ink">
      {body}
    </Link>
  ) : (
    <div className="rounded-[18px] border border-line bg-paper p-5">{body}</div>
  );
}

/** /admin: today's orders and revenue, to pack & ship, COD to collect, low stock, latest. */
export function Dashboard() {
  const admin = useAdminSession((s) => s.admin);
  const { data, error } = useAdminData<AdminDashboard>('/admin/dashboard');
  const orders = can(admin, 'orders');
  return (
    <AdminPage
      title={`hello, ${admin?.name.split(' ')[0] ?? 'there'}`}
      intro="Here’s the shop today."
    >
      <ErrorNote message={error} />
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat
              label={`today’s orders · ${data.today.orders}`}
              value={formatINR(data.today.revenue)}
            />
            <Stat
              label="to pack"
              value={String(data.toPack)}
              href={orders ? '/admin/orders?status=confirmed' : undefined}
            />
            <Stat
              label="to ship"
              value={String(data.toShip)}
              href={orders ? '/admin/orders?status=packed' : undefined}
            />
            <Stat
              label={`COD to collect · ${data.codToCollect.orders}`}
              value={formatINR(data.codToCollect.amount)}
            />
          </div>
          <div className={data.latest ? 'grid gap-6 xl:grid-cols-[2fr_1fr]' : 'grid gap-6'}>
            {data.latest ? (
              <section aria-labelledby="latest-title">
                <h2 id="latest-title" className="m-0 mb-3 text-[18px] font-normal">
                  latest orders
                </h2>
                <Table label="Latest orders" head={['order', 'customer', 'status', 'total']}>
                  {data.latest.map((o) => (
                    <tr key={o.id}>
                      <Td>
                        {orders ? (
                          <Link href={`/admin/orders/${o.id}`} className="underline">
                            {o.number}
                          </Link>
                        ) : (
                          o.number
                        )}
                        <span className="block text-[12px] text-cocoa-700">
                          {when(o.createdAt)}
                        </span>
                      </Td>
                      <Td>{o.customerName}</Td>
                      <Td>
                        <StatusPill tone={orderTone(o.status)}>{statusLabel(o.status)}</StatusPill>
                      </Td>
                      <Td className="price">{formatINR(o.total)}</Td>
                    </tr>
                  ))}
                </Table>
              </section>
            ) : null}
            <section aria-labelledby="low-title">
              <h2 id="low-title" className="m-0 mb-3 text-[18px] font-normal">
                low stock
              </h2>
              {data.lowStock.length ? (
                <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[14px]">
                  {data.lowStock.map((v) => (
                    <li
                      key={`${v.productId}-${v.variantName}`}
                      className="flex justify-between gap-3 rounded-[12px] bg-blush px-3 py-2"
                    >
                      <span>
                        {v.productName}
                        {v.variantName !== 'default' ? ` · ${v.variantName}` : ''}
                      </span>
                      <b className={v.stock === 0 ? 'text-rose' : ''}>{v.stock} left</b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted m-0 text-[14px]">Everything is well stocked.</p>
              )}
            </section>
          </div>
        </>
      )}
    </AdminPage>
  );
}
