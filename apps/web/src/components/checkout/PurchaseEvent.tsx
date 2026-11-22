'use client';

import type { OrderView } from '@bb/shared';
import { useEffect } from 'react';
import { trackPurchaseOnce } from '@/lib/analytics';

/** Analytics: `purchase` once per confirmed order on this device. Renders nothing. */
export function PurchaseEvent({ order }: { order: OrderView }) {
  useEffect(() => {
    const f = order.full;
    if (!f || order.status !== 'confirmed') return;
    trackPurchaseOnce({
      name: 'purchase',
      transactionId: order.number,
      value: order.total,
      shipping: f.shippingFee,
      items: [
        ...f.items.map((i) => ({
          item_id: `${i.productName}|${i.variantName}`,
          item_name: i.productName,
          price: i.unitPrice / 100,
          quantity: i.quantity,
          ...(i.variantName !== 'default' ? { item_variant: i.variantName } : {}),
        })),
        ...f.boxes.map((b) => ({
          item_id: `box:${b.boxName}`,
          item_name: `${b.boxName} (built gift box)`,
          price: (b.boxPrice + b.items.reduce((s, i) => s + i.lineTotal, 0) - b.saving) / 100,
          quantity: 1,
        })),
      ],
    });
  }, [order]);
  return null;
}
