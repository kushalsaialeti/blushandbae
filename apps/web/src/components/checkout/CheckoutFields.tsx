'use client';

import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { Input } from '@/components/ui/Field';

export interface ContactValues {
  name: string;
  phone: string;
  email: string;
}

export interface AddressValues {
  pincode: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
}

export type FieldErrors = Partial<Record<string, string>>;

export function CheckoutCard({
  step,
  title,
  id,
  children,
}: {
  step: number;
  title: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="rounded-[22px] border border-line p-5 lg:px-6 lg:py-[22px]"
    >
      <h2 id={id} className="m-0 text-[17px] font-medium">
        {step} · {title}
      </h2>
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

export function ContactCard({
  value,
  onChange,
  errors,
}: {
  value: ContactValues;
  onChange: (v: ContactValues) => void;
  errors: FieldErrors;
}) {
  return (
    <CheckoutCard step={1} title="contact" id="co-contact">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
        <Input
          id="co-name"
          label="full name"
          autoComplete="name"
          value={value.name}
          error={errors['contact.name']}
          onChange={(e) => {
            onChange({ ...value, name: e.target.value });
          }}
          wrapperClassName="md:col-span-2"
        />
        <Input
          id="co-phone"
          label="mobile number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="98765 43210"
          value={value.phone}
          error={errors['contact.phone']}
          hint="for delivery updates from the courier"
          onChange={(e) => {
            onChange({ ...value, phone: e.target.value });
          }}
        />
        <Input
          id="co-email"
          label="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={value.email}
          error={errors['contact.email']}
          hint="for your order confirmation"
          onChange={(e) => {
            onChange({ ...value, email: e.target.value });
          }}
        />
      </div>
    </CheckoutCard>
  );
}

export function AddressCard({
  value,
  onChange,
  errors,
  place,
  looking,
  before,
  after,
}: {
  /** Saved-address picker (signed in). */
  before?: ReactNode;
  /** "save this address" (signed in). */
  after?: ReactNode;
  value: AddressValues;
  onChange: (v: AddressValues) => void;
  errors: FieldErrors;
  /** "Hyderabad, Telangana" once the pincode is looked up. */
  place: string | null;
  looking: boolean;
}) {
  const set = (patch: Partial<AddressValues>) => {
    onChange({ ...value, ...patch });
  };
  return (
    <CheckoutCard step={2} title="delivery address" id="co-address">
      {before}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
        <Input
          id="co-pincode"
          label="pincode"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          value={value.pincode}
          error={errors['shippingAddress.pincode']}
          onChange={(e) => {
            set({ pincode: e.target.value.replace(/\D/g, '').slice(0, 6) });
          }}
        />
        <p className="m-0 flex items-end pb-3 text-[14px] text-cocoa-700" aria-live="polite">
          {looking ? (
            'finding your area…'
          ) : place ? (
            <span className="text-sage">
              <Check aria-hidden size={15} strokeWidth={2} className="mr-1 inline align-[-2px]" />
              {place}
            </span>
          ) : null}
        </p>
        <Input
          id="co-line1"
          label="house, street, area"
          autoComplete="address-line1"
          value={value.line1}
          error={errors['shippingAddress.line1']}
          onChange={(e) => {
            set({ line1: e.target.value });
          }}
          wrapperClassName="md:col-span-2"
        />
        <Input
          id="co-line2"
          label="landmark (optional)"
          autoComplete="address-line2"
          value={value.line2}
          error={errors['shippingAddress.line2']}
          onChange={(e) => {
            set({ line2: e.target.value });
          }}
          wrapperClassName="md:col-span-2"
        />
        <Input
          id="co-city"
          label="city"
          autoComplete="address-level2"
          value={value.city}
          error={errors['shippingAddress.city']}
          onChange={(e) => {
            set({ city: e.target.value });
          }}
        />
        <Input
          id="co-state"
          label="state"
          autoComplete="address-level1"
          value={value.state}
          error={errors['shippingAddress.state']}
          onChange={(e) => {
            set({ state: e.target.value });
          }}
        />
      </div>
      {after}
    </CheckoutCard>
  );
}
