'use client';

import type { BagVariant, Paise } from '@bb/shared';
import { useEffect, useState } from 'react';
import type { BagLine } from '@/components/layout/BagDrawer';
import { api } from './api';
import { type CartLine, useCartStore } from './cart';
import { boxMeta, describeBox, useGiftingConfig } from './gifting';

const FONT_LABEL = { script: 'script', clean: 'clean', cute: 'cute' } as const;

/** Variant details by ID, shared across components so reopening the drawer doesn't refetch. */
const cache = new Map<string, BagVariant>();

export interface BagView {
  lines: BagLine[];
  /** Display subtotal; checkout re-prices on the server. */
  subtotal: Paise;
  loading: boolean;
  /** Lines whose product is no longer sold (shown so the shopper can remove them). */
  unavailable: CartLine[];
}

function describe(line: CartLine, v: BagVariant): BagLine {
  const meta = [
    v.variantName !== 'default' ? v.variantName : null,
    line.personalisation
      ? `“${line.personalisation.text}” ${FONT_LABEL[line.personalisation.font]}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    id: line.key,
    name: v.productName,
    ...(meta ? { meta } : {}),
    quantity: line.quantity,
    lineTotal: v.price * line.quantity,
    image: v.image,
    maxQuantity: Math.max(1, Math.min(10, v.stock)),
    href: `/products/${v.productSlug}`,
    productId: v.productId,
  };
}

/** Prices the stored bag lines for display by looking up their variants. */
export function useBagView(): BagView {
  const lines = useCartStore((s) => s.lines);
  const boxes = useCartStore((s) => s.boxes);
  const config = useGiftingConfig(boxes.length > 0);
  const [, setVersion] = useState(0);
  const missing = [...new Set(lines.map((l) => l.variantId))].filter((id) => !cache.has(id));
  const missingKey = missing.sort().join(',');

  useEffect(() => {
    if (!missingKey) return;
    const controller = new AbortController();
    api
      .get<{ variants: BagVariant[] }>(`/catalog/variants?ids=${missingKey}`, controller.signal)
      .then(({ variants }) => {
        for (const v of variants) cache.set(v.variantId, v);
        setVersion((n) => n + 1);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) console.error('could not load bag items', err);
      });
    return () => {
      controller.abort();
    };
  }, [missingKey]);

  const view: BagLine[] = [];
  const unavailable: CartLine[] = [];
  for (const line of lines) {
    const v = cache.get(line.variantId);
    if (!v) continue;
    if (!v.isActive || v.stock <= 0) unavailable.push(line);
    else view.push(describe(line, v));
  }
  if (config) {
    for (const box of boxes) {
      const d = describeBox(box, config);
      if (!d) continue;
      view.push({
        id: box.key,
        name: d.name,
        meta: boxMeta(box, d),
        quantity: 1,
        fixedQuantity: true,
        lineTotal: d.price.total,
        image: null,
      });
    }
  }
  return {
    lines: view,
    subtotal: view.reduce((s, l) => s + l.lineTotal, 0),
    loading: missing.length > 0 || (boxes.length > 0 && !config),
    unavailable,
  };
}
