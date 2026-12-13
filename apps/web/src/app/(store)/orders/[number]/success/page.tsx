import { formatINR, MINUS, orderNumberSchema, type OrderView } from '@bb/shared';
import type { Metadata } from 'next';
import Image from '@/components/ui/Image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { HeartsBand } from '@/components/brand/HeartsBand';
import { Placeholder } from '@/components/brand/Placeholder';
import { OrderTimeline, statusLine } from '@/components/checkout/OrderTimeline';
import { ConfirmedMark } from '@/components/checkout/ConfirmedMark';
import { PendingRefresh } from '@/components/checkout/PendingRefresh';
import { PurchaseEvent } from '@/components/checkout/PurchaseEvent';
import { buttonClass } from '@/components/ui/Button';
import { apiGetPrivate } from '@/lib/server';

export const metadata: Metadata = { title: 'thank you', robots: { index: false, follow: false } };

function Row({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className={`flex justify-between gap-3 ${tone ?? ''}`}>
      <span>{label}</span>
      <span className="price font-medium">{value}</span>
    </div>
  );
}

/** Order success (section 5.5): opened with the signed access token, so guests need no account. */
export default async function OrderSuccessPage(props: PageProps<'/orders/[number]/success'>) {
  const [{ number: raw }, sp] = await Promise.all([props.params, props.searchParams]);
  const number = orderNumberSchema.safeParse(raw);
  const t = typeof sp.t === 'string' ? sp.t : '';
  if (!number.success || !t) notFound();
  const data = await apiGetPrivate<{ order: OrderView }>(
    `/orders/${number.data}?t=${encodeURIComponent(t)}`,
  );
  if (!data) notFound();
  const o = data.order;
  const f = o.full;

  return (
    <HeartsBand aria-labelledby="success-title">
      <div className="mx-auto grid grid-cols-[minmax(0,1fr)] max-w-[1100px] items-start gap-8 px-5 py-10 lg:grid-cols-[1fr_380px] lg:gap-14 lg:px-12 lg:py-16">
        <div className="rise">
          <ConfirmedMark confirmed={o.status === 'confirmed'} />
          <PurchaseEvent order={o} />
          <h1
            id="success-title"
            className="mt-5 mb-0 text-[40px] leading-[1.05] font-light tracking-[0.05em] text-cocoa lg:text-[54px]"
          >
            {o.status === 'pending_payment' ? 'almost there,' : 'thank you,'}{' '}
            <span className="script text-[52px] lg:text-[68px]">bae</span>
          </h1>
          <p className="mt-3 max-w-[520px] text-[17px] leading-[1.6] text-cocoa-700">
            {statusLine(o)}
          </p>
          {o.status === 'pending_payment' ? <PendingRefresh /> : null}

          <div className="mt-5 flex flex-col gap-3 rounded-[20px] bg-paper px-[22px] py-5">
            <div className="flex justify-between text-[14px]">
              <span className="text-cocoa-700">order</span>
              <b className="font-semibold">#{o.number}</b>
            </div>
            <OrderTimeline order={o} />
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={`/track?number=${o.number}`} className={buttonClass({ variant: 'dark' })}>
              track order
            </Link>
            <Link href="/shop?sort=newest" className={buttonClass({ variant: 'line' })}>
              keep shopping
            </Link>
          </div>
        </div>

        {f ? (
          <section
            aria-labelledby="success-items"
            className="rise d2 flex flex-col gap-4 rounded-[24px] bg-paper p-6"
          >
            <h2 id="success-items" className="m-0 text-[20px] font-normal tracking-[0.04em]">
              your order
            </h2>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {f.items.map((i, n) => (
                <li key={n} className="flex items-center gap-3">
                  <span className="relative block h-[70px] w-[58px] shrink-0 overflow-hidden rounded-[29px_29px_6px_6px]">
                    {i.image ? (
                      <Image src={i.image} alt="" fill sizes="58px" className="object-cover" />
                    ) : (
                      <Placeholder tone="blush" className="absolute inset-0" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 text-[14px]">
                    {i.productName}
                    <div className="text-[12px] text-cocoa-700">
                      {[
                        i.variantName !== 'default' ? i.variantName : null,
                        i.personalisation ? `“${i.personalisation.text}”` : null,
                        `qty ${i.quantity}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  <span className="price text-[14px]">{formatINR(i.lineTotal)}</span>
                </li>
              ))}
            </ul>
            {f.boxes.map((b, n) => (
              <div key={`box-${n}`} className="rounded-[16px] bg-blush px-4 py-3 text-[14px]">
                <div className="flex justify-between gap-3">
                  <b className="font-medium">{b.boxName}</b>
                  <span className="text-cocoa-700">{b.wrapName} ribbon</span>
                </div>
                <ul className="m-0 mt-1.5 list-none p-0 text-[13px] text-cocoa-700">
                  {b.items.map((i, k) => (
                    <li key={k}>
                      {i.productName}
                      {i.variantName !== 'default' ? ` · ${i.variantName}` : ''}
                    </li>
                  ))}
                </ul>
                {b.saving > 0 ? (
                  <p className="m-0 mt-1.5 text-[13px] text-sage">
                    box saving {MINUS}
                    {formatINR(b.saving)}
                  </p>
                ) : null}
                {b.noteMessage || b.noteTo ? (
                  <p className="hand m-0 mt-2 text-[20px] leading-[1.25] text-ink">
                    {b.noteTo ? `dear ${b.noteTo},` : null}
                    {b.noteTo ? <br /> : null}
                    {b.noteMessage}
                    {b.noteFrom ? (
                      <>
                        <br />— {b.noteFrom} ♡
                      </>
                    ) : null}
                  </p>
                ) : null}
              </div>
            ))}
            <div className="flex flex-col gap-[7px] border-t border-line pt-3 text-[14px]">
              <Row label="subtotal" value={formatINR(f.subtotal)} />
              {f.giftWrapFee > 0 ? (
                <Row label="gift wrap & note" value={formatINR(f.giftWrapFee)} />
              ) : null}
              <Row
                label="shipping"
                value={f.shippingFee === 0 ? 'free' : formatINR(f.shippingFee)}
                {...(f.shippingFee === 0 ? { tone: 'text-sage' } : {})}
              />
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
                <b className="font-medium">
                  {o.paymentMethod === 'cod' ? 'to pay on delivery' : 'total'}
                </b>
                <b className="price font-semibold">{formatINR(o.total)}</b>
              </div>
            </div>
            {f.giftNote ? (
              <div className="rounded-[14px] bg-blush px-4 py-3">
                <div className="eyebrow">gift note</div>
                <p className="hand m-0 mt-1 text-[22px] text-ink">{f.giftNote}</p>
              </div>
            ) : null}
            <div className="border-t border-line pt-3 text-[14px] leading-[1.6]">
              <div className="eyebrow mb-1">delivering to</div>
              {f.shippingAddress.name}
              <br />
              {f.shippingAddress.line1}
              {f.shippingAddress.line2 ? (
                <>
                  <br />
                  {f.shippingAddress.line2}
                </>
              ) : null}
              <br />
              {f.shippingAddress.city}, {f.shippingAddress.state} {f.shippingAddress.pincode}
            </div>
          </section>
        ) : null}
      </div>
    </HeartsBand>
  );
}
