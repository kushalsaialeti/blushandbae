'use client';

import {
  couponCodeSchema,
  createOrderSchema,
  formatINR,
  phoneSchema,
  pincodeSchema,
  type CreateOrderResponse,
  type PaymentInit,
  type PaymentMethod,
  type PaymentResultResponse,
  type PincodeLookupResponse,
  type StorefrontSettings,
} from '@bb/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ScriptWord } from '@/components/brand/ScriptWord';
import { buttonClass } from '@/components/ui/Button';
import { api, ClientApiError } from '@/lib/api';
import { useCartStore } from '@/lib/cart';
import {
  cartBoxes,
  cartItems,
  openRazorpay,
  orderErrorDetails,
  successHref,
  useQuote,
  type GatewayResult,
  type PaymentHandlers,
  type QuoteRequestBody,
} from '@/lib/checkout';
import { useUiStore } from '@/lib/ui';
import {
  AddressCard,
  ContactCard,
  type AddressValues,
  type ContactValues,
  type FieldErrors,
} from './CheckoutFields';
import { MockPaymentDialog } from './MockPaymentDialog';
import { OrderSummary } from './OrderSummary';
import { PaymentOptions } from './PaymentOptions';

const FIELD_ORDER = [
  'contact.name',
  'contact.phone',
  'contact.email',
  'shippingAddress.pincode',
  'shippingAddress.line1',
  'shippingAddress.line2',
  'shippingAddress.city',
  'shippingAddress.state',
  'giftNote',
];
const FIELD_IDS: Record<string, string> = {
  'contact.name': 'co-name',
  'contact.phone': 'co-phone',
  'contact.email': 'co-email',
  'shippingAddress.pincode': 'co-pincode',
  'shippingAddress.line1': 'co-line1',
  'shippingAddress.line2': 'co-line2',
  'shippingAddress.city': 'co-city',
  'shippingAddress.state': 'co-state',
  giftNote: 'co-gift-note',
};

/** shippingAddress.name / .phone come from the contact card, so their errors show there. */
function fieldKey(path: string): string {
  if (path === 'shippingAddress.name') return 'contact.name';
  if (path === 'shippingAddress.phone') return 'contact.phone';
  return path;
}

function focusFirst(errors: FieldErrors) {
  const first = FIELD_ORDER.find((k) => errors[k]);
  const id = first ? FIELD_IDS[first] : undefined;
  if (id) document.getElementById(id)?.focus();
}

interface Pending {
  number: string;
  token: string;
  payment: PaymentInit;
  /** The order body (without expectedTotal) it was placed with. */
  key: string;
}

/** The one-page checkout (section 5.5): contact, address, payment, live summary. */
export function CheckoutView({ settings }: { settings: StorefrontSettings }) {
  const router = useRouter();
  const hydrated = useUiStore((s) => s.hydrated);
  const lines = useCartStore((s) => s.lines);
  const boxes = useCartStore((s) => s.boxes);
  const giftWrap = useCartStore((s) => s.giftWrap);
  const setGiftWrap = useCartStore((s) => s.setGiftWrap);
  const setQuantity = useCartStore((s) => s.setQuantity);
  const removeLine = useCartStore((s) => s.remove);
  const clearBag = useCartStore((s) => s.clear);

  const [contact, setContact] = useState<ContactValues>({ name: '', phone: '', email: '' });
  const [address, setAddress] = useState<AddressValues>({
    pincode: '',
    line1: '',
    line2: '',
    city: '',
    state: '',
  });
  const [lookup, setLookup] = useState<{ pincode: string; found: PincodeLookupResponse | null }>({
    pincode: '',
    found: null,
  });
  const [chosen, setChosen] = useState<PaymentMethod>(
    settings.onlinePaymentsEnabled ? 'online' : 'cod',
  );
  const [couponInput, setCouponInput] = useState('');
  const [couponCode, setCouponCode] = useState<string | undefined>(undefined);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [giftNote, setGiftNote] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [mockPayment, setMockPayment] = useState<PaymentInit | null>(null);
  /** Set once the order is confirmed: the bag empties while the success page loads. */
  const [placed, setPlaced] = useState(false);

  const pincodeOk = pincodeSchema.safeParse(address.pincode).success;
  const phone = phoneSchema.safeParse(contact.phone);

  // City and state from the pincode (a convenience; the fields stay editable).
  useEffect(() => {
    if (!pincodeOk) return;
    const controller = new AbortController();
    const pin = address.pincode;
    api
      .get<PincodeLookupResponse>(`/checkout/pincode/${pin}`, controller.signal)
      .then((found) => {
        setLookup({ pincode: pin, found });
        setAddress((a) => (a.pincode === pin ? { ...a, city: found.city, state: found.state } : a));
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLookup({ pincode: pin, found: null });
      });
    return () => {
      controller.abort();
    };
  }, [address.pincode, pincodeOk]);

  const quoteBody: QuoteRequestBody | null =
    hydrated && (lines.length || boxes.length)
      ? {
          items: cartItems(lines),
          giftBoxes: cartBoxes(boxes),
          ...(couponCode ? { couponCode } : {}),
          ...(pincodeOk ? { pincode: address.pincode } : {}),
          ...(phone.success ? { phone: phone.data } : {}),
          paymentMethod: 'online',
          giftWrap,
        }
      : null;
  const { quote, error: quoteError, refresh } = useQuote(quoteBody);

  const onlineOk = quote ? quote.online.available : settings.onlinePaymentsEnabled;
  const codOk = quote?.cod.available ?? false;
  // The method in use: what the shopper chose, unless it isn't available right now.
  const method: PaymentMethod =
    chosen === 'cod'
      ? codOk || !onlineOk
        ? 'cod'
        : 'online'
      : onlineOk || !codOk
        ? 'online'
        : 'cod';
  const total = quote ? (method === 'cod' ? quote.cod.total : quote.online.total) : null;
  const methodAvailable = method === 'cod' ? codOk : onlineOk;

  const orderBody = useMemo(
    () => ({
      items: cartItems(lines),
      giftBoxes: cartBoxes(boxes),
      ...(couponCode && quote?.coupon?.status === 'applied' ? { couponCode } : {}),
      paymentMethod: method,
      giftWrap,
      ...(giftWrap && giftNote.trim() ? { giftNote } : {}),
      contact,
      shippingAddress: {
        name: contact.name,
        phone: contact.phone,
        line1: address.line1,
        ...(address.line2.trim() ? { line2: address.line2 } : {}),
        city: address.city,
        state: address.state,
        pincode: address.pincode,
      },
    }),
    [lines, boxes, couponCode, quote?.coupon?.status, method, giftWrap, giftNote, contact, address],
  );

  const finish = (number: string, token: string) => {
    setPlaced(true);
    clearBag();
    router.push(successHref(number, token));
  };

  const paymentHandlers = (p: Pending): PaymentHandlers => ({
    onSuccess: (result: GatewayResult) => {
      setBusy(true);
      api
        .post<PaymentResultResponse>('/payments/verify', { orderNumber: p.number, ...result })
        .then(() => {
          finish(p.number, p.token);
        })
        .catch((err: unknown) => {
          setBusy(false);
          setNotice(
            err instanceof ClientApiError ? err.message : 'We couldn’t confirm your payment.',
          );
        });
    },
    onFailure: (reason: string) => {
      void api
        .post(`/payments/failed?t=${encodeURIComponent(p.token)}`, {
          orderNumber: p.number,
          reason,
        })
        .catch(() => undefined);
      setBusy(false);
      setNotice(`${reason} Nothing was charged. You can try again.`);
    },
    onDismiss: () => {
      setBusy(false);
      setNotice(
        'Payment not completed. Your order is saved for a little while: tap pay to try again.',
      );
    },
  });

  const startPayment = async (p: Pending) => {
    setPending(p);
    if (p.payment.provider === 'mock') {
      setMockPayment(p.payment);
      return;
    }
    try {
      await openRazorpay(p.payment, p.number, paymentHandlers(p));
    } catch {
      setBusy(false);
      setNotice('We couldn’t open the payment window. Check your connection and try again.');
    }
  };

  const submit = async () => {
    setNotice(null);
    const body = { ...orderBody, ...(total !== null ? { expectedTotal: total } : {}) };
    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const k = fieldKey(issue.path.map(String).join('.'));
        next[k] ??= issue.message;
      }
      setErrors(next);
      focusFirst(next);
      return;
    }
    setErrors({});
    setBusy(true);
    const key = JSON.stringify(orderBody);
    try {
      if (pending?.key === key && method === 'online') {
        const { payment } = await api.post<{ payment: PaymentInit }>(
          `/orders/${pending.number}/pay?t=${encodeURIComponent(pending.token)}`,
        );
        await startPayment({ ...pending, payment });
        return;
      }
      const res = await api.post<CreateOrderResponse>('/orders', body);
      if (!res.payment) {
        finish(res.order.number, res.accessToken);
        return;
      }
      await startPayment({
        number: res.order.number,
        token: res.accessToken,
        payment: res.payment,
        key,
      });
    } catch (err: unknown) {
      setBusy(false);
      if (!(err instanceof ClientApiError)) {
        setNotice('Something went wrong. Please try again.');
        return;
      }
      if (err.code === 'validation' && err.fields) {
        const next: FieldErrors = {};
        for (const [k, msgs] of Object.entries(err.fields)) next[fieldKey(k)] = msgs[0];
        setErrors(next);
        focusFirst(next);
        return;
      }
      if (err.code === 'not_payable') setPending(null);
      const { quote: fresh } = orderErrorDetails(err);
      setNotice(
        err.code === 'total_changed' && fresh
          ? `Your total is now ${formatINR(method === 'cod' ? fresh.cod.total : fresh.online.total)}. Please check it and tap again.`
          : err.message,
      );
      refresh();
    }
  };

  const applyCoupon = () => {
    const parsed = couponCodeSchema.safeParse(couponInput);
    if (!parsed.success) {
      setCouponError(parsed.error.issues[0]?.message ?? 'Check the code.');
      return;
    }
    setCouponError(null);
    setCouponCode(parsed.data);
  };

  if (placed) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-24 text-center" role="status">
        <p className="m-0 text-[30px] font-light tracking-[0.05em] text-cocoa">
          order <ScriptWord headingSize={30}>placed</ScriptWord>
        </p>
        <p className="muted m-0 text-[15px]">Opening your order…</p>
      </div>
    );
  }

  if (hydrated && lines.length === 0 && boxes.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 px-6 py-24 text-center">
        <h1 className="m-0 text-[34px] font-light tracking-[0.05em] text-cocoa">
          your bag is <ScriptWord headingSize={34}>empty</ScriptWord>
        </h1>
        <p className="muted m-0 text-[15px]">Add a few little things and come back here.</p>
        <Link href="/shop?sort=newest" className={buttonClass({ variant: 'dark' })}>
          shop new in
        </Link>
      </div>
    );
  }

  const ctaLabel =
    total === null
      ? 'checking your total…'
      : method === 'cod'
        ? `place order · ${formatINR(total)}`
        : `pay ${formatINR(total)}`;

  return (
    <div className="mx-auto grid max-w-[1240px] items-start gap-6 px-5 pt-6 pb-40 lg:grid-cols-[1fr_420px] lg:gap-12 lg:px-12 lg:pt-9 lg:pb-16">
      <form
        id="checkout-form"
        noValidate
        className="flex flex-col gap-[18px]"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h1 className="m-0 text-[36px] font-light tracking-[0.05em] text-cocoa lg:text-[44px]">
          almost <ScriptWord headingSize={44}>yours</ScriptWord>
        </h1>
        {notice || quoteError ? (
          <p role="alert" className="m-0 rounded-[16px] bg-blush px-4 py-3 text-[14px] text-rose">
            {notice ?? quoteError}
          </p>
        ) : null}
        <ContactCard value={contact} onChange={setContact} errors={errors} />
        <AddressCard
          value={address}
          onChange={setAddress}
          errors={errors}
          looking={pincodeOk && lookup.pincode !== address.pincode}
          place={
            pincodeOk && lookup.pincode === address.pincode && lookup.found
              ? `${lookup.found.city}, ${lookup.found.state}`
              : null
          }
        />
        <PaymentOptions
          method={method}
          onChange={setChosen}
          quote={quote}
          onlineEnabled={settings.onlinePaymentsEnabled}
          prepaidDiscount={settings.prepaidDiscount}
        />
      </form>

      <OrderSummary
        quote={quote}
        method={method}
        total={total}
        onRemoveLine={(index, box) => {
          const key = box ? boxes[index]?.key : lines[index]?.key;
          if (key) removeLine(key);
        }}
        onSetQuantity={(index, quantity) => {
          const line = lines[index];
          if (line) setQuantity(line.key, quantity);
        }}
        coupon={{
          input: couponInput,
          onInput: (v) => {
            setCouponInput(v);
            setCouponError(null);
          },
          onApply: applyCoupon,
          onRemove: () => {
            setCouponCode(undefined);
            setCouponInput('');
          },
          error: couponError,
          applied: quote?.coupon?.status === 'applied',
        }}
        giftWrap={{
          checked: giftWrap,
          onChange: setGiftWrap,
          note: giftNote,
          onNote: setGiftNote,
          noteError: errors.giftNote,
          fee: settings.giftWrapFee,
        }}
        cta={{
          label: ctaLabel,
          disabled: !quote || quote.problems.length > 0 || !methodAvailable,
          busy,
          note:
            method === 'cod' ? 'pay in cash when it arrives' : 'UPI · cards · netbanking · wallets',
        }}
      />

      <MockPaymentDialog
        payment={mockPayment}
        onClose={() => {
          setMockPayment(null);
        }}
        handlers={
          pending
            ? paymentHandlers(pending)
            : { onSuccess: () => undefined, onFailure: () => undefined, onDismiss: () => undefined }
        }
      />
    </div>
  );
}
