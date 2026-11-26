'use client';

/**
 * Checkout in the browser. The server prices everything (rule 4): this module only sends variant
 * IDs, quantities and personalisation, and shows what POST /checkout/quote returns.
 */
import type { PaymentInit, PaymentMethod, QuoteProblem, QuoteResponse } from '@bb/shared';
import { useEffect, useState } from 'react';
import { api, ClientApiError } from './api';
import type { CartBox, CartLine } from './cart';

export const QUOTE_DEBOUNCE_MS = 250;

export interface QuoteRequestBody {
  items: { variantId: string; quantity: number; personalisation?: CartLine['personalisation'] }[];
  giftBoxes: Omit<CartBox, 'key'>[];
  couponCode?: string;
  pincode?: string;
  phone?: string;
  email?: string;
  paymentMethod: PaymentMethod;
  giftWrap: boolean;
}

/** Built boxes as the API takes them (IDs and the note; the server prices them). */
export function cartBoxes(boxes: readonly CartBox[]): QuoteRequestBody['giftBoxes'] {
  return boxes.map(({ key: _key, ...box }) => box);
}

export function cartItems(lines: readonly CartLine[]): QuoteRequestBody['items'] {
  return lines.map((l) => ({
    variantId: l.variantId,
    quantity: l.quantity,
    ...(l.personalisation ? { personalisation: l.personalisation } : {}),
  }));
}

export interface QuoteState {
  quote: QuoteResponse | null;
  loading: boolean;
  error: string | null;
}

/** Re-quotes 250 ms after the last change; earlier requests are aborted. */
export function useQuote(body: QuoteRequestBody | null): QuoteState & { refresh: () => void } {
  const [state, setState] = useState<QuoteState>({ quote: null, loading: true, error: null });
  const [tick, setTick] = useState(0);
  const key = body ? JSON.stringify(body) : '';

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setState((s) => ({ ...s, loading: true }));
      api
        .post<QuoteResponse>('/checkout/quote', JSON.parse(key) as unknown, controller.signal)
        .then((quote) => {
          setState({ quote, loading: false, error: null });
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setState((s) => ({
            ...s,
            loading: false,
            error: err instanceof ClientApiError ? err.message : 'Couldn’t update your total.',
          }));
        });
    }, QUOTE_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, tick]);

  return {
    ...state,
    refresh: () => {
      setTick((n) => n + 1);
    },
  };
}

/** The `details` of a 409 from POST /orders (problems and/or the new quote). */
export function orderErrorDetails(err: ClientApiError): {
  problems: QuoteProblem[];
  quote: QuoteResponse | null;
} {
  const d = err.details;
  if (typeof d !== 'object' || d === null) return { problems: [], quote: null };
  const problems =
    'problems' in d && Array.isArray(d.problems) ? (d.problems as QuoteProblem[]) : [];
  const quote =
    'quote' in d && typeof d.quote === 'object' && d.quote !== null
      ? (d.quote as QuoteResponse)
      : null;
  return { problems, quote };
}

// ---------- Razorpay Checkout ----------

export interface GatewayResult {
  gatewayOrderId: string;
  gatewayPaymentId: string;
  signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: 'payment.failed', handler: (response: unknown) => void) => void;
}
type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

const RAZORPAY_SRC = 'https://checkout.razorpay.com/v1/checkout.js';
let loading: Promise<RazorpayConstructor> | null = null;

function razorpayFromWindow(): RazorpayConstructor | null {
  const w = window as unknown as { Razorpay?: unknown };
  return typeof w.Razorpay === 'function' ? (w.Razorpay as RazorpayConstructor) : null;
}

/** Loads checkout.js only when a shopper pays online (section 12: lazy, checkout only). */
export function loadRazorpay(): Promise<RazorpayConstructor> {
  const ready = razorpayFromWindow();
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<RazorpayConstructor>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = RAZORPAY_SRC;
    script.async = true;
    script.onload = () => {
      const ctor = razorpayFromWindow();
      if (ctor) resolve(ctor);
      else reject(new Error('Razorpay did not load'));
    };
    script.onerror = () => {
      loading = null;
      reject(new Error('Razorpay did not load'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

function failureReason(response: unknown): string {
  if (typeof response === 'object' && response !== null && 'error' in response) {
    const e = response.error;
    if (
      typeof e === 'object' &&
      e !== null &&
      'description' in e &&
      typeof e.description === 'string'
    ) {
      return e.description;
    }
  }
  return 'The payment didn’t go through.';
}

export interface PaymentHandlers {
  onSuccess: (result: GatewayResult) => void;
  onFailure: (reason: string) => void;
  onDismiss: () => void;
}

/** Opens Razorpay Checkout for a gateway order the API created. */
export async function openRazorpay(
  payment: PaymentInit,
  orderNumber: string,
  handlers: PaymentHandlers,
): Promise<void> {
  const Razorpay = await loadRazorpay();
  const rzp = new Razorpay({
    key: payment.keyId,
    amount: payment.amount,
    currency: payment.currency,
    order_id: payment.gatewayOrderId,
    name: 'blush & bae',
    description: `order ${orderNumber}`,
    prefill: payment.prefill,
    theme: { color: '#4A2E24' },
    handler: (r: {
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    }) => {
      handlers.onSuccess({
        gatewayOrderId: r.razorpay_order_id,
        gatewayPaymentId: r.razorpay_payment_id,
        signature: r.razorpay_signature,
      });
    },
    modal: { ondismiss: handlers.onDismiss },
  });
  rzp.on('payment.failed', (response) => {
    handlers.onFailure(failureReason(response));
  });
  rzp.open();
}

export function successHref(number: string, token: string): string {
  return `/orders/${number}/success?t=${encodeURIComponent(token)}`;
}
