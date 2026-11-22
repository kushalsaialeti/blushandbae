'use client';

import { DEFAULT_CHECKOUT_SETTINGS, formatINR, type CheckoutSettings } from '@bb/shared';
import { createContext, use, useState, type ReactNode } from 'react';
import { BagDrawer, type BagLine } from '@/components/layout/BagDrawer';
import { Header } from '@/components/layout/Header';
import type { ProductCardData } from '@/components/product/ProductCard';
import { demoProducts, demoSuggest } from './demo-data';
import { liveHref } from '@/lib/routes';

interface DemoStore {
  addToBag: (product: ProductCardData) => void;
  isWished: (id: string) => boolean;
  toggleWish: (id: string) => void;
  openBag: () => void;
}

const DemoContext = createContext<DemoStore | null>(null);

export function useDemoStore(): DemoStore {
  const ctx = use(DemoContext);
  if (!ctx) throw new Error('useDemoStore must be used inside <StyleguideChrome>');
  return ctx;
}

const settings: CheckoutSettings = DEFAULT_CHECKOUT_SETTINGS;

/**
 * Styleguide-only state: a local bag and wishlist so the header counts, bag drawer and product
 * cards can be exercised before the real cart store (Phase 4) exists.
 */
export function StyleguideChrome({ top, children }: { top?: ReactNode; children: ReactNode }) {
  const [lines, setLines] = useState<{ productId: string; quantity: number }[]>([
    { productId: 'p2', quantity: 1 },
  ]);
  const [wished, setWished] = useState<Set<string>>(() => new Set(['p1', 'p5']));
  const [bagOpen, setBagOpen] = useState(false);
  const [giftWrap, setGiftWrap] = useState(false);

  const byId = new Map(demoProducts.map((p) => [p.id, p]));
  const bagLines: BagLine[] = lines.flatMap((l) => {
    const p = byId.get(l.productId);
    return p
      ? [
          {
            id: p.id,
            name: p.name,
            quantity: l.quantity,
            lineTotal: p.price * l.quantity,
            maxQuantity: Math.min(10, p.stockLeft ?? 10),
            href: `/products/${p.slug}`,
          },
        ]
      : [];
  });
  const subtotal = bagLines.reduce((s, l) => s + l.lineTotal, 0);
  const count = bagLines.reduce((n, l) => n + l.quantity, 0);

  const store: DemoStore = {
    addToBag: (product) => {
      setLines((prev) => {
        const found = prev.find((l) => l.productId === product.id);
        return found
          ? prev.map((l) =>
              l.productId === product.id ? { ...l, quantity: Math.min(10, l.quantity + 1) } : l,
            )
          : [...prev, { productId: product.id, quantity: 1 }];
      });
      setBagOpen(true);
    },
    isWished: (id) => wished.has(id),
    toggleWish: (id) => {
      setWished((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    openBag: () => {
      setBagOpen(true);
    },
  };

  return (
    <DemoContext value={store}>
      {top}
      <Header
        bagCount={count}
        wishlistCount={wished.size}
        onOpenBag={() => {
          setBagOpen(true);
        }}
        suggest={demoSuggest}
      />
      {children}
      <BagDrawer
        checkoutHref={liveHref('/checkout')}
        bagHref={liveHref('/bag')}
        open={bagOpen}
        onOpenChange={setBagOpen}
        lines={bagLines}
        subtotal={subtotal}
        freeShippingThreshold={settings.freeShippingThreshold}
        onQuantityChange={(id, quantity) => {
          setLines((prev) => prev.map((l) => (l.productId === id ? { ...l, quantity } : l)));
        }}
        onRemove={(id) => {
          setLines((prev) => prev.filter((l) => l.productId !== id));
        }}
        giftWrap={{ checked: giftWrap, fee: settings.giftWrapFee, onChange: setGiftWrap }}
        paymentNote={`UPI · cards · wallets · pay online & save ${formatINR(settings.prepaidDiscount)}`}
      />
    </DemoContext>
  );
}
