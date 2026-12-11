'use client';

import {
  CONTENT_LABELS,
  PRODUCT_ATTENTION,
  PRODUCT_ATTENTION_LABELS,
  STOCK_REASON_LABELS,
  formatINR,
  statusLabel,
  type AdminDashboard,
  type AdminOrderRow,
} from '@bb/shared';
import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';
import { quickActions } from '@/lib/admin-nav';
import { can, useAdminSession } from '@/lib/admin-session';
import { AdminPage, ErrorNote, Loading, StatusPill, Table, Td, useAdminData } from './ui';
import { indiaTime } from './content/india-time';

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
    <Link href={href} className="rounded-[16px] border border-line bg-paper p-5 hover:border-ink">
      {body}
    </Link>
  ) : (
    <div className="rounded-[16px] border border-line bg-paper p-5">{body}</div>
  );
}

function Panel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <h2 id={id} className="m-0 text-[18px] font-normal">
        {title}
      </h2>
      {children}
    </section>
  );
}

interface Warning {
  key: string;
  label: string;
  count: number;
  href: string;
}

/** Everything that needs someone's attention, each linking to the filtered list. */
function warningsOf(d: AdminDashboard): Warning[] {
  const list: Warning[] = [];
  if (d.catalog) {
    for (const a of PRODUCT_ATTENTION) {
      list.push({
        key: a,
        label: `products ${PRODUCT_ATTENTION_LABELS[a]}`,
        count: d.catalog.attention[a],
        href: `/admin/products?attention=${a}`,
      });
    }
  }
  if (d.content) {
    list.push(
      {
        key: 'content-failed',
        label: 'scheduled website publishes that failed',
        count: d.content.filter((b) => b.scheduleFailed).length,
        href: '/admin/content',
      },
      {
        key: 'content-refresh',
        label: 'website changes the shop didn’t refresh',
        count: d.content.filter((b) => b.refreshFailed).length,
        href: '/admin/content',
      },
      {
        key: 'content-review',
        label: 'website drafts waiting for a review',
        count: d.content.filter((b) => b.inReview).length,
        href: '/admin/content',
      },
      {
        key: 'content',
        label: 'website drafts not published',
        count: d.content.filter((b) => b.hasUnpublishedChanges && !b.inReview).length,
        href: '/admin/content',
      },
    );
  }
  if (d.payments) {
    list.push({
      key: 'refunds',
      label: 'paid orders to refund in Razorpay',
      count: d.payments.needsRefund.length,
      href: '/admin/orders?status=cancelled&paymentStatus=paid',
    });
  }
  if (d.pendingReviews !== null) {
    list.push({
      key: 'reviews',
      label: 'reviews waiting for you',
      count: d.pendingReviews,
      href: '/admin/reviews',
    });
  }
  return list.filter((w) => w.count > 0);
}

/**
 * /admin: quick actions, today's orders, what needs attention (each warning opens the matching
 * filtered list), catalogue and website-content status. Each panel appears only for admins who
 * can open that area; every number is live from the API.
 */
/** How often the open dashboard refetches (stock and payments move with every order). */
const REFRESH_MS = 30_000;

export function Dashboard() {
  const admin = useAdminSession((s) => s.admin);
  const { data, error, reload } = useAdminData<AdminDashboard>('/admin/dashboard');
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') reload();
    }, REFRESH_MS);
    return () => {
      clearInterval(t);
    };
  }, [reload]);
  const orders = can(admin, 'orders');
  const actions = quickActions(admin);
  const warnings = data ? warningsOf(data) : [];
  return (
    <AdminPage
      title={`hello, ${admin?.name.split(' ')[0] ?? 'there'}`}
      intro="Here’s the shop today."
    >
      <nav aria-label="Quick actions">
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {actions.map((a) => (
            <li key={a.id}>
              <Link href={a.href} className="btn btn-line btn-sm">
                {a.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <ErrorNote message={error} />
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat
              label={`today’s orders · ${String(data.today.orders)}`}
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
              label={`COD to collect · ${String(data.codToCollect.orders)}`}
              value={formatINR(data.codToCollect.amount)}
            />
          </div>

          {data.payments ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat
                label={`paid online today · ${String(data.payments.paidToday.orders)}`}
                value={formatINR(data.payments.paidToday.amount)}
                href="/admin/orders?method=online&paymentStatus=paid"
              />
              <Stat
                label="failed payment attempts today"
                value={String(data.payments.failedToday)}
              />
              {data.inventory ? (
                <>
                  <Stat label="units ordered today" value={String(data.inventory.soldToday)} />
                  <Stat
                    label="units held by unpaid orders"
                    value={String(data.inventory.reservedUnpaid)}
                    href="/admin/orders?status=pending_payment"
                  />
                </>
              ) : null}
            </div>
          ) : null}

          {data.catalog || data.pendingReviews !== null || data.content || data.payments ? (
            <Panel id="attention-title" title="needs attention">
              {warnings.length ? (
                <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2 xl:grid-cols-3">
                  {warnings.map((w) => (
                    <li key={w.key}>
                      <Link
                        href={w.href}
                        className="flex min-h-11 items-center justify-between gap-3 rounded-[12px] border border-line px-4 py-2 text-[14px] hover:border-ink"
                      >
                        <span>{w.label}</span>
                        <b className="text-rose">{w.count}</b>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted m-0 text-[14px]">Nothing needs attention right now.</p>
              )}
            </Panel>
          ) : null}

          <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
            <div className="flex min-w-0 flex-col gap-6">
              {data.latest ? (
                <Panel id="latest-title" title="latest orders">
                  <Table label="Latest orders" head={['order', 'customer', 'status', 'total']}>
                    {data.latest.map((o) => (
                      <tr key={o.id}>
                        <Td>
                          <Link href={`/admin/orders/${o.id}`} className="underline">
                            {o.number}
                          </Link>
                          <span className="block text-[12px] text-cocoa-700">
                            {when(o.createdAt)}
                          </span>
                        </Td>
                        <Td>{o.customerName}</Td>
                        <Td>
                          <StatusPill tone={orderTone(o.status)}>
                            {statusLabel(o.status)}
                          </StatusPill>
                        </Td>
                        <Td className="price">{formatINR(o.total)}</Td>
                      </tr>
                    ))}
                  </Table>
                </Panel>
              ) : null}
              {data.content ? (
                <Panel id="content-title" title="website content">
                  <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[14px]">
                    {data.content.slice(0, 5).map((b) => (
                      <li key={b.key}>
                        <Link
                          href={`/admin/content/${b.key}`}
                          className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 rounded-[12px] px-3 py-2 hover:bg-blush"
                        >
                          <span className="flex flex-wrap items-center gap-2 font-medium">
                            {CONTENT_LABELS[b.key]}
                            {b.scheduleFailed ? (
                              <StatusPill tone="bad">scheduled publish failed</StatusPill>
                            ) : b.inReview ? (
                              <StatusPill tone="plain">waiting for review</StatusPill>
                            ) : b.hasUnpublishedChanges ? (
                              <StatusPill tone="plain">unpublished changes</StatusPill>
                            ) : null}
                            {b.nextScheduledAt ? (
                              <StatusPill tone="plain">
                                publishes {indiaTime(b.nextScheduledAt)}
                              </StatusPill>
                            ) : null}
                          </span>
                          <span className="text-[13px] text-cocoa-700">
                            {b.updatedAt
                              ? `changed ${when(b.updatedAt)}${b.updatedBy ? ` by ${b.updatedBy}` : ''}`
                              : 'launch text, never changed'}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <Link href="/admin/content" className="self-start text-[14px] underline">
                    all website content
                  </Link>
                </Panel>
              ) : null}
            </div>
            <div className="flex min-w-0 flex-col gap-6">
              {data.catalog ? (
                <Panel id="catalog-title" title="catalogue">
                  <div className="grid grid-cols-3 gap-2">
                    {(['active', 'draft', 'archived'] as const).map((s) => (
                      <Link
                        key={s}
                        href={`/admin/products?status=${s}`}
                        className="rounded-[12px] border border-line px-3 py-2 hover:border-ink"
                      >
                        <span className="block text-[12px] text-cocoa-700">
                          {s === 'active' ? 'live' : s === 'draft' ? 'drafts' : 'archived'}
                        </span>
                        <span className="block text-[22px] font-light text-ink">
                          {data.catalog?.[s]}
                        </span>
                      </Link>
                    ))}
                  </div>
                </Panel>
              ) : null}
              {data.payments?.needsRefund.length ? (
                <Panel id="refund-title" title="refunds owed">
                  <p className="muted m-0 text-[13px]">
                    Paid online, then cancelled. Refund each one in the Razorpay dashboard; the
                    order updates itself when Razorpay confirms.
                  </p>
                  <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[14px]">
                    {data.payments.needsRefund.map((o) => (
                      <li key={o.id}>
                        <Link
                          href={`/admin/orders/${o.id}`}
                          className="flex min-h-11 items-center justify-between gap-3 rounded-[12px] bg-blush px-3 py-2"
                        >
                          <span className="underline">{o.number}</span>
                          <b className="price text-rose">
                            {formatINR(o.total - o.refunded)}
                            {o.refunded ? ' left' : ''}
                          </b>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Panel>
              ) : null}
              {data.inventory ? (
                <Panel id="stock-title" title="stock">
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      href="/admin/products?stock=out"
                      className="rounded-[12px] border border-line px-3 py-2 hover:border-ink"
                    >
                      <span className="block text-[12px] text-cocoa-700">sold out options</span>
                      <span className="block text-[22px] font-light text-ink">
                        {data.inventory.outOfStock}
                      </span>
                    </Link>
                    <Link
                      href="/admin/products?stock=low"
                      className="rounded-[12px] border border-line px-3 py-2 hover:border-ink"
                    >
                      <span className="block text-[12px] text-cocoa-700">running low</span>
                      <span className="block text-[22px] font-light text-ink">
                        {data.inventory.lowStock}
                      </span>
                    </Link>
                  </div>
                  <h3 className="m-0 text-[14px] font-medium">latest stock changes</h3>
                  {data.inventory.movements.length ? (
                    <ul
                      className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]"
                      aria-live="polite"
                    >
                      {data.inventory.movements.map((m) => (
                        <li
                          key={`${m.at}-${m.productId}-${m.variantName}-${String(m.delta)}`}
                          className="flex justify-between gap-3 border-b border-line py-1.5 last:border-b-0"
                        >
                          <span className="min-w-0">
                            {m.productName}
                            {m.variantName !== 'default' ? ` · ${m.variantName}` : ''}
                            <span className="block text-cocoa-700">
                              {STOCK_REASON_LABELS[m.reason]}
                              {m.orderNumber ? ` · ${m.orderNumber}` : ''} · {when(m.at)}
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <b className={m.delta < 0 ? 'text-rose' : 'text-sage'}>
                              {m.delta > 0 ? '+' : '−'}
                              {Math.abs(m.delta)}
                            </b>
                            <span className="block text-cocoa-700">{m.stockAfter} left</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted m-0 text-[13px]">No stock changes yet.</p>
                  )}
                </Panel>
              ) : null}
              <Panel id="low-title" title="low stock">
                {data.lowStock.length ? (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[14px]">
                    {data.lowStock.map((v) => (
                      <li
                        key={`${v.productId}-${v.variantName}`}
                        className="flex justify-between gap-3 rounded-[12px] bg-blush px-3 py-2"
                      >
                        <span className="min-w-0">
                          {v.productName}
                          {v.variantName !== 'default' ? ` · ${v.variantName}` : ''}
                        </span>
                        <b className={v.stock === 0 ? 'shrink-0 text-rose' : 'shrink-0'}>
                          {v.stock} left
                        </b>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted m-0 text-[14px]">Everything is well stocked.</p>
                )}
              </Panel>
            </div>
          </div>
        </>
      )}
    </AdminPage>
  );
}
