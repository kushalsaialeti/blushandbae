'use client';

import { formatINR, type PaymentMethod, type QuoteResponse } from '@bb/shared';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { CheckoutCard } from './CheckoutFields';

const UPI_APPS = ['GPay', 'PhonePe', 'Paytm', 'any UPI app'];

function OptionCard({
  value,
  checked,
  disabled,
  title,
  sub,
  tag,
  onSelect,
  children,
}: {
  value: PaymentMethod;
  checked: boolean;
  disabled: boolean;
  title: string;
  sub: string;
  tag: ReactNode;
  onSelect: () => void;
  children?: ReactNode;
}) {
  const id = `pay-${value}`;
  return (
    <div
      className={cn(
        'rounded-[18px] border-[1.5px] transition-colors duration-200',
        checked ? 'border-ink bg-paper' : 'border-line',
        disabled && 'opacity-60',
      )}
    >
      <label
        htmlFor={id}
        className={cn(
          'relative flex min-h-11 items-center gap-3.5 px-[18px] py-4',
          disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        )}
      >
        <input
          id={id}
          type="radio"
          name="paymentMethod"
          value={value}
          checked={checked}
          disabled={disabled}
          onChange={onSelect}
          aria-describedby={`${id}-sub`}
          // A real radio stretched invisibly over the card: clicks, keyboard and screen readers
          // all use the native control; the dot below is only its picture.
          className="peer absolute inset-0 m-0 size-full cursor-[inherit] appearance-none rounded-[18px] opacity-0"
        />
        <span
          aria-hidden
          className="flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink"
        >
          <span className={cn('size-2.5 rounded-full', checked ? 'bg-ink' : 'bg-transparent')} />
        </span>
        <span className="flex-1">
          <span className="block text-[16px] font-medium">{title}</span>
          <span id={`${id}-sub`} className="text-[13px] text-cocoa-700">
            {sub}
          </span>
        </span>
        {tag}
      </label>
      {checked && children ? (
        <div className="rise px-[18px] pb-[18px] pl-[52px]">{children}</div>
      ) : null}
    </div>
  );
}

/** "pay online" and "cash on delivery" as large radio cards (section 5.5). */
export function PaymentOptions({
  method,
  onChange,
  quote,
  onlineEnabled,
  prepaidDiscount,
}: {
  method: PaymentMethod;
  onChange: (m: PaymentMethod) => void;
  quote: QuoteResponse | null;
  onlineEnabled: boolean;
  prepaidDiscount: number;
}) {
  const onlineOk = quote ? quote.online.available : onlineEnabled;
  const cod = quote?.cod;
  const save = quote ? quote.online.prepaidDiscount : prepaidDiscount;
  return (
    <CheckoutCard step={3} title="payment" id="co-payment">
      <div role="radiogroup" aria-labelledby="co-payment" className="flex flex-col gap-2.5">
        <OptionCard
          value="online"
          checked={method === 'online'}
          disabled={!onlineOk}
          title="pay online"
          sub={
            onlineOk
              ? 'UPI, cards, netbanking and wallets'
              : 'Online payment isn’t available right now.'
          }
          tag={
            onlineOk && save > 0 ? (
              <span className="badge bg-paper text-sage">save {formatINR(save)}</span>
            ) : null
          }
          onSelect={() => {
            onChange('online');
          }}
        >
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Works with">
            {UPI_APPS.map((a) => (
              <li key={a} className="chip pointer-events-none">
                {a}
              </li>
            ))}
          </ul>
        </OptionCard>
        <OptionCard
          value="cod"
          checked={method === 'cod'}
          disabled={!cod?.available}
          title="cash on delivery"
          sub={cod ? cod.message : 'Enter your pincode to check cash on delivery.'}
          tag={
            cod?.available ? (
              cod.fee > 0 ? (
                <span className="badge text-rose">+{formatINR(cod.fee)}</span>
              ) : null
            ) : (
              <span className="badge text-rose">unavailable</span>
            )
          }
          onSelect={() => {
            onChange('cod');
          }}
        >
          {onlineOk && save > 0 ? (
            <p className="m-0 text-[13px] leading-[1.55] text-cocoa-700">
              Prefer to save {formatINR(save)}?{' '}
              <button
                type="button"
                className="tap-44 min-h-6 border-0 bg-transparent p-0 text-rose underline underline-offset-2"
                onClick={() => {
                  onChange('online');
                }}
              >
                Switch to online.
              </button>
            </p>
          ) : null}
        </OptionCard>
      </div>
    </CheckoutCard>
  );
}
