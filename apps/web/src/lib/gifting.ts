'use client';

import { giftBoxPrice, type GiftBoxPrice, type GiftingConfig } from '@bb/shared';
import { useEffect, useState } from 'react';
import { api } from './api';
import type { CartBox } from './cart';

let cached: GiftingConfig | null = null;
let pending: Promise<GiftingConfig> | null = null;

/** GET /api/gifting/config once per tab (boxes, ribbons, tiers, items). */
export function loadGiftingConfig(): Promise<GiftingConfig> {
  if (cached) return Promise.resolve(cached);
  pending ??= api
    .get<GiftingConfig>('/gifting/config')
    .then((c) => {
      cached = c;
      return c;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** The gifting config, loaded when `enabled` (null until it arrives). */
export function useGiftingConfig(enabled = true, initial: GiftingConfig | null = null) {
  const [config, setConfig] = useState<GiftingConfig | null>(initial ?? cached);
  useEffect(() => {
    if (initial) cached ??= initial;
    if (!enabled || config) return;
    let live = true;
    loadGiftingConfig()
      .then((c) => {
        if (live) setConfig(c);
      })
      .catch((err: unknown) => {
        console.error('gifting config unavailable', err);
      });
    return () => {
      live = false;
    };
  }, [enabled, config, initial]);
  return config;
}

export interface BoxDisplay {
  name: string;
  capacity: number;
  wrapName: string;
  itemNames: string[];
  price: GiftBoxPrice;
}

/** Display price of a built box from the config (checkout re-prices on the server). */
export function describeBox(box: CartBox, config: GiftingConfig): BoxDisplay | null {
  const b = config.boxes.find((x) => x.id === box.boxId);
  const w = config.wraps.find((x) => x.id === box.wrapId);
  if (!b || !w) return null;
  const items = box.itemVariantIds.flatMap((id) => {
    const i = config.items.find((x) => x.variantId === id);
    return i ? [i] : [];
  });
  return {
    name: b.name,
    capacity: b.capacity,
    wrapName: w.name,
    itemNames: items.map((i) => i.name),
    price: giftBoxPrice(
      { boxPrice: b.price, wrapPrice: w.price, itemPrices: items.map((i) => i.price) },
      config.tiers,
    ),
  };
}

/** "6 items · deep rose ribbon · note for riya" */
export function boxMeta(box: CartBox, d: BoxDisplay): string {
  return [
    `${d.itemNames.length} ${d.itemNames.length === 1 ? 'item' : 'items'}`,
    `${d.wrapName} ribbon`,
    box.noteTo ? `note for ${box.noteTo}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
