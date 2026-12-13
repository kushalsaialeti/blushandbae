'use client';

import { trackOrderSchema, type OrderView } from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { api, ClientApiError } from '@/lib/api';
import { OrderTimeline, statusLine } from './OrderTimeline';

/** Order number + mobile → status timeline, courier and AWB (section 3, /track). */
export function TrackForm({ initialNumber }: { initialNumber: string }) {
  const [number, setNumber] = useState(initialNumber);
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<{ number?: string; phone?: string }>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [order, setOrder] = useState<OrderView | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setNotice(null);
    const parsed = trackOrderSchema.safeParse({ number, phone });
    if (!parsed.success) {
      const next: { number?: string; phone?: string } = {};
      for (const i of parsed.error.issues) {
        const k = i.path[0];
        if ((k === 'number' || k === 'phone') && !next[k]) next[k] = i.message;
      }
      setErrors(next);
      document.getElementById(next.number ? 'track-number' : 'track-phone')?.focus();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const r = await api.post<{ order: OrderView }>('/orders/track', parsed.data);
      setOrder(r.order);
    } catch (err: unknown) {
      setOrder(null);
      setNotice(err instanceof ClientApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-x grid grid-cols-[minmax(0,1fr)] gap-8 py-10 lg:grid-cols-[minmax(0,460px)_1fr] lg:gap-16 lg:py-16">
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Input
          id="track-number"
          autoCapitalize="characters"
          label="order number"
          placeholder="BB10001"
          autoComplete="off"
          value={number}
          error={errors.number}
          onChange={(e) => {
            setNumber(e.target.value);
          }}
        />
        <Input
          id="track-phone"
          label="mobile number used for the order"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          error={errors.phone}
          onChange={(e) => {
            setPhone(e.target.value);
          }}
        />
        <Button type="submit" variant="dark" disabled={busy} className="w-fit">
          {busy ? 'looking…' : 'track order'}
        </Button>
        {notice ? (
          <p role="alert" className="m-0 text-[14px] text-rose">
            {notice}
          </p>
        ) : null}
      </form>

      <div aria-live="polite">
        {order ? (
          <section
            aria-label={`Order ${order.number}`}
            className="flex flex-col gap-4 rounded-[24px] bg-blush p-6"
          >
            <div className="flex justify-between text-[15px]">
              <span className="text-cocoa-700">order</span>
              <b className="font-semibold">#{order.number}</b>
            </div>
            <p className="m-0 text-[15px]">{statusLine(order)}</p>
            <OrderTimeline order={order} />
            {order.courier || order.awb ? (
              <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 border-t border-line pt-3 text-[14px]">
                {order.courier ? (
                  <>
                    <dt className="text-cocoa-700">courier</dt>
                    <dd className="m-0">{order.courier}</dd>
                  </>
                ) : null}
                {order.awb ? (
                  <>
                    <dt className="text-cocoa-700">tracking number (AWB)</dt>
                    <dd className="m-0">{order.awb}</dd>
                  </>
                ) : null}
              </dl>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}
