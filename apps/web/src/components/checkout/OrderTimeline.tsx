import type { OrderView } from '@bb/shared';
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';

const LABELS: Record<OrderView['timeline'][number]['status'], string> = {
  confirmed: 'order confirmed',
  packed: 'packed with love',
  shipped: 'shipped',
  delivered: 'delivered',
};

function when(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso));
}

/** The 4-step customer timeline (confirmed, packed, shipped, delivered). */
export function OrderTimeline({ order }: { order: OrderView }) {
  const stopped = order.status === 'cancelled' || order.status === 'rto';
  const nextIndex = order.timeline.findIndex((t) => t.at === null);
  return (
    <ol className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Order progress">
      {order.timeline.map((step, i) => {
        const done = step.at !== null;
        const current = !stopped && i === nextIndex && order.status !== 'pending_payment';
        return (
          <li key={step.status} className="flex items-center gap-3 text-[14px]">
            <span
              aria-hidden
              className={cn(
                'flex size-[22px] shrink-0 items-center justify-center rounded-full text-[11px] text-paper',
                done ? 'bg-sage' : current ? 'bg-rosegold' : 'bg-line',
              )}
            >
              {done ? <Check size={13} strokeWidth={2.4} /> : current ? '…' : null}
            </span>
            <span className={done || current ? 'text-ink' : 'text-cocoa-700'}>
              {LABELS[step.status]}
              {step.at ? <span className="muted"> · {when(step.at)}</span> : null}
              <span className="sr-only">{done ? ', done' : current ? ', next' : ', to come'}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function statusLine(order: OrderView): string {
  switch (order.status) {
    case 'pending_payment':
      return 'We’re waiting for your payment to be confirmed.';
    case 'confirmed':
      return order.paymentMethod === 'cod'
        ? 'Your cash on delivery order is confirmed. We’ll start packing it soon.'
        : 'Payment received and your order is confirmed. We’ll start packing it soon.';
    case 'packed':
      return 'Your order is packed and will be on its way soon.';
    case 'shipped':
      return 'Your order is on its way.';
    case 'delivered':
      return 'Your order has been delivered. We hope she loves it.';
    case 'cancelled':
      return order.paymentStatus === 'paid'
        ? 'This order expired before your payment came through. Please contact us with your order number and we’ll sort it out.'
        : 'This order was cancelled because the payment wasn’t completed.';
    case 'rto':
      return 'This order came back to us undelivered.';
  }
}
