'use client';

import { formatINR, MINUS, statusLabel, type AdminOrderDetail, type OrderStatus } from '@bb/shared';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Overlay';
import { api } from '@/lib/api';
import { apiErrors } from '@/lib/forms';
import { orderTone, when } from './Dashboard';
import { AdminPage, ErrorNote, Loading, StatusPill, useAdminData } from './ui';

const ACTION: Partial<Record<OrderStatus, string>> = {
  packed: 'mark packed',
  shipped: 'mark shipped',
  delivered: 'mark delivered',
  cancelled: 'cancel order',
  rto: 'mark returned (RTO)',
};

function Row({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className={`flex justify-between gap-3 ${tone ?? ''}`}>
      <span>{label}</span>
      <span className="price">{value}</span>
    </div>
  );
}

/** /admin/orders/[id] (section 3). */
export function OrderAdmin({ id }: { id: string }) {
  const { data, setData, error } = useAdminData<AdminOrderDetail>(`/admin/orders/${id}`);
  const [action, setAction] = useState<OrderStatus | null>(null);
  const [courier, setCourier] = useState('');
  const [awb, setAwb] = useState('');
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ courier?: string; awb?: string }>({});
  const [message, setMessage] = useState<string | null>(null);
  const [internal, setInternal] = useState('');
  const [busy, setBusy] = useState(false);

  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading />;
  const o = data.view;
  const f = o.full;

  const run = (fn: () => Promise<AdminOrderDetail>) => {
    setBusy(true);
    setMessage(null);
    fn()
      .then((d) => {
        setData(d);
        setAction(null);
        setNote('');
      })
      .catch((err: unknown) => {
        setMessage(apiErrors(err).message);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const confirmAction = () => {
    if (!action) return;
    if (action === 'shipped') {
      const e = {
        ...(courier.trim() ? {} : { courier: 'Add the courier.' }),
        ...(awb.trim() ? {} : { awb: 'Add the AWB (tracking) number.' }),
      };
      setFieldErrors(e);
      if (e.courier || e.awb) {
        document.getElementById(e.courier ? 'ship-courier' : 'ship-awb')?.focus();
        return;
      }
    }
    run(() =>
      api.patch<AdminOrderDetail>(`/admin/orders/${id}/status`, {
        status: action,
        ...(action === 'shipped' ? { courier: courier.trim(), awb: awb.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    );
  };

  const canCollect =
    o.paymentMethod === 'cod' &&
    o.paymentStatus === 'pending' &&
    ['shipped', 'delivered'].includes(o.status);

  return (
    <AdminPage
      title={`order ${o.number}`}
      intro={`placed ${when(o.createdAt)}`}
      actions={
        <>
          <Link href="/admin/orders" className="btn btn-line btn-sm print:hidden">
            all orders
          </Link>
          <Button
            variant="line"
            size="sm"
            className="print:hidden"
            onClick={() => {
              window.print();
            }}
          >
            print packing slip
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <StatusPill tone={orderTone(o.status)}>{statusLabel(o.status)}</StatusPill>
        <span className="text-[14px]">
          {o.paymentMethod === 'cod' ? 'cash on delivery' : 'paid online'} · payment{' '}
          {o.paymentStatus}
        </span>
        {o.courier || o.awb ? (
          <span className="text-[14px] text-cocoa-700">
            {o.courier} · AWB {o.awb}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2 print:hidden" role="group" aria-label="Order actions">
        {data.nextStatuses.map((s) => (
          <Button
            key={s}
            variant={s === 'cancelled' || s === 'rto' ? 'line' : 'dark'}
            size="sm"
            onClick={() => {
              setFieldErrors({});
              setMessage(null);
              setAction(s);
            }}
          >
            {ACTION[s] ?? statusLabel(s)}
          </Button>
        ))}
        {canCollect ? (
          <Button
            variant="line"
            size="sm"
            disabled={busy}
            onClick={() => {
              run(() => api.patch<AdminOrderDetail>(`/admin/orders/${id}/cod-paid`, {}));
            }}
          >
            mark cash collected
          </Button>
        ) : null}
        {data.nextStatuses.length === 0 && !canCollect ? (
          <span className="muted text-[14px]">No further steps for this order.</span>
        ) : null}
      </div>
      {!action ? <ErrorNote message={message} /> : null}

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <section
          aria-labelledby="slip-title"
          className="flex flex-col gap-4 rounded-[20px] border border-line p-5"
        >
          <h2 id="slip-title" className="m-0 text-[18px] font-normal">
            items
          </h2>
          {f ? (
            <>
              <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[14px]">
                {f.items.map((i, k) => (
                  <li key={k} className="flex justify-between gap-3">
                    <span>
                      {i.quantity} × {i.productName}
                      {i.variantName !== 'default' ? ` · ${i.variantName}` : ''}
                      {i.personalisation ? (
                        <b className="font-medium">
                          {' '}
                          · print “{i.personalisation.text}” ({i.personalisation.font})
                        </b>
                      ) : null}
                    </span>
                    <span className="price">{formatINR(i.lineTotal)}</span>
                  </li>
                ))}
              </ul>
              {f.boxes.map((b, k) => (
                <div key={k} className="rounded-[14px] bg-blush p-4 text-[14px]">
                  <b className="font-medium">
                    {b.boxName} · {b.wrapName} ribbon
                  </b>
                  {b.hidePrices ? (
                    <span className="text-cocoa-700"> · hide prices inside</span>
                  ) : null}
                  <ul className="m-0 mt-2 list-disc pl-5">
                    {b.items.map((i, n) => (
                      <li key={n}>
                        {i.productName}
                        {i.variantName !== 'default' ? ` · ${i.variantName}` : ''}
                      </li>
                    ))}
                  </ul>
                  {b.noteMessage || b.noteTo ? (
                    <p className="hand m-0 mt-2 text-[20px]">
                      to {b.noteTo || '—'}: {b.noteMessage} — {b.noteFrom || '—'}
                    </p>
                  ) : null}
                </div>
              ))}
              {f.giftNote ? (
                <div className="rounded-[14px] bg-blush p-4 text-[14px]">
                  <b className="font-medium">gift wrap note</b>
                  <p className="hand m-0 mt-1 text-[20px]">{f.giftNote}</p>
                </div>
              ) : null}
              <div className="flex flex-col gap-1 border-t border-line pt-3 text-[14px]">
                <Row label="subtotal" value={formatINR(f.subtotal)} />
                {f.giftWrapFee > 0 ? (
                  <Row label="gift wrap" value={formatINR(f.giftWrapFee)} />
                ) : null}
                <Row label="shipping" value={f.shippingFee ? formatINR(f.shippingFee) : 'free'} />
                {f.couponDiscount > 0 ? (
                  <Row
                    label={f.couponCode ?? 'coupon'}
                    value={`${MINUS}${formatINR(f.couponDiscount)}`}
                  />
                ) : null}
                {f.prepaidDiscount > 0 ? (
                  <Row label="prepaid saving" value={`${MINUS}${formatINR(f.prepaidDiscount)}`} />
                ) : null}
                {f.codFee > 0 ? <Row label="COD fee" value={formatINR(f.codFee)} /> : null}
                <Row label="total" value={<b>{formatINR(o.total)}</b>} />
              </div>
            </>
          ) : null}
        </section>

        <div className="flex flex-col gap-4">
          <section
            aria-labelledby="cust-title"
            className="rounded-[20px] border border-line p-5 text-[14px] leading-[1.6]"
          >
            <h2 id="cust-title" className="m-0 mb-2 text-[18px] font-normal">
              customer
            </h2>
            {data.customer.name}
            <br />
            {data.customer.phone} · {data.customer.email}
            {data.customer.userId ? (
              <span className="block text-cocoa-700">has an account</span>
            ) : null}
            {f ? (
              <>
                <div className="eyebrow mt-3 mb-1">ship to</div>
                {f.shippingAddress.name}, {f.shippingAddress.phone}
                <br />
                {f.shippingAddress.line1}
                {f.shippingAddress.line2 ? `, ${f.shippingAddress.line2}` : ''}
                <br />
                {f.shippingAddress.city}, {f.shippingAddress.state} {f.shippingAddress.pincode}
              </>
            ) : null}
            {data.gatewayOrderId ? (
              <p className="m-0 mt-3 text-[12px] break-all text-cocoa-700">
                gateway order {data.gatewayOrderId}
                {data.gatewayPaymentId ? ` · payment ${data.gatewayPaymentId}` : ''}
              </p>
            ) : null}
          </section>

          {data.paymentLog.length || data.needsRefund ? (
            <section
              aria-labelledby="paylog-title"
              className="rounded-[20px] border border-line p-5 print:hidden"
            >
              <h2 id="paylog-title" className="m-0 mb-2 text-[18px] font-normal">
                payment log
              </h2>
              {data.needsRefund ? (
                <p
                  role="note"
                  className="m-0 mb-3 rounded-[12px] bg-blush px-3 py-2 text-[14px] text-rose"
                >
                  Paid {formatINR(o.total)} online but cancelled
                  {data.amountRefunded
                    ? ` (${formatINR(data.amountRefunded)} refunded so far)`
                    : ''}
                  . Refund it in the Razorpay dashboard; this order updates when Razorpay confirms.
                </p>
              ) : data.amountRefunded ? (
                <p className="m-0 mb-3 text-[14px]">
                  Refunded {formatINR(data.amountRefunded)} of {formatINR(o.total)}.
                </p>
              ) : null}
              <ol className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
                {data.paymentLog.map((l, i) => (
                  <li
                    key={`${l.at}-${String(i)}`}
                    className="flex flex-wrap justify-between gap-x-3 border-b border-line py-1.5 last:border-b-0"
                  >
                    <span>
                      <b className="font-medium">{l.kind.replaceAll('_', ' ')}</b>
                      <span className="text-cocoa-700">
                        {' '}
                        · {l.source}
                        {l.method ? ` · ${l.method}` : ''}
                        {l.amount !== null ? ` · ${formatINR(l.amount)}` : ''}
                      </span>
                      {l.note ? <span className="block text-cocoa-700">{l.note}</span> : null}
                      {l.gatewayPaymentId ? (
                        <span className="block break-all text-cocoa-700">{l.gatewayPaymentId}</span>
                      ) : null}
                    </span>
                    <span className="text-cocoa-700">{when(l.at)}</span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          <section
            aria-labelledby="tl-title"
            className="rounded-[20px] border border-line p-5 print:hidden"
          >
            <h2 id="tl-title" className="m-0 mb-2 text-[18px] font-normal">
              timeline &amp; notes
            </h2>
            <ol className="m-0 flex list-none flex-col gap-2 p-0 text-[13px]">
              {data.events.map((e, k) => (
                <li key={k}>
                  <b className="font-medium">{e.type.replace(/_/g, ' ')}</b>
                  <span className="text-cocoa-700">
                    {' '}
                    · {when(e.at)}
                    {e.actor ? ` · ${e.actor}` : ''}
                  </span>
                  {e.note ? <span className="block">{e.note}</span> : null}
                </li>
              ))}
            </ol>
            <form
              className="mt-4 flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!internal.trim()) return;
                run(() =>
                  api.post<AdminOrderDetail>(`/admin/orders/${id}/notes`, {
                    note: internal.trim(),
                  }),
                );
                setInternal('');
              }}
            >
              <Textarea
                id="order-note"
                label="internal note (only the team sees it)"
                value={internal}
                maxLength={1000}
                onChange={(e) => {
                  setInternal(e.target.value);
                }}
              />
              <Button type="submit" variant="line" size="sm" className="self-start" disabled={busy}>
                add note
              </Button>
            </form>
          </section>
        </div>
      </div>

      <Dialog
        open={action !== null}
        onOpenChange={(open) => {
          if (!open) setAction(null);
        }}
        title={action ? (ACTION[action] ?? statusLabel(action)) : ''}
      >
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            confirmAction();
          }}
        >
          <ErrorNote message={message} />
          {action === 'shipped' ? (
            <>
              <Input
                id="ship-courier"
                label="courier"
                placeholder="Delhivery, Blue Dart…"
                value={courier}
                error={fieldErrors.courier}
                onChange={(e) => {
                  setCourier(e.target.value);
                }}
              />
              <Input
                id="ship-awb"
                label="AWB (tracking) number"
                value={awb}
                error={fieldErrors.awb}
                onChange={(e) => {
                  setAwb(e.target.value);
                }}
              />
            </>
          ) : null}
          {action === 'cancelled' || action === 'rto' ? (
            <p className="m-0 text-[14px]">
              The items go back into stock.
              {action === 'cancelled' && o.paymentStatus === 'paid'
                ? ' This order was paid online: refund it from the Razorpay dashboard.'
                : ''}
            </p>
          ) : null}
          <Input
            id="status-note"
            label="note (optional)"
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
            }}
          />
          <Button type="submit" variant="dark" disabled={busy}>
            {busy ? 'saving…' : 'confirm'}
          </Button>
        </form>
      </Dialog>
    </AdminPage>
  );
}
