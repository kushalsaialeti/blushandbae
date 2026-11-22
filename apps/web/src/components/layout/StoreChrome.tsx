'use client';

import { formatINR, type StorefrontSettings } from '@bb/shared';
import { useBagView } from '@/lib/bag-view';
import { useCartStore } from '@/lib/cart';
import { useHydrateStores } from '@/lib/hydrate';
import { useSessionBootstrap } from '@/lib/session';
import { liveHref } from '@/lib/routes';
import { useUiStore } from '@/lib/ui';
import { useWishlistStore } from '@/lib/wishlist';
import { BagDrawer } from './BagDrawer';
import { Header } from './Header';

/**
 * The interactive store shell: header (live bag + wishlist counts, search), and the bag drawer
 * that opens on "add to bag" from anywhere. Persisted stores load after mount so the server
 * HTML and the first client render agree.
 */
export function StoreChrome({ settings }: { settings: StorefrontSettings }) {
  const hydrated = useHydrateStores();
  useSessionBootstrap(hydrated);
  const bagOpen = useUiStore((s) => s.bagOpen);
  const setBagOpen = useUiStore((s) => s.setBagOpen);
  const wishlistCount = useWishlistStore((s) => s.productIds.length);
  const giftWrap = useCartStore((s) => s.giftWrap);
  const setGiftWrap = useCartStore((s) => s.setGiftWrap);
  const setQuantity = useCartStore((s) => s.setQuantity);
  const remove = useCartStore((s) => s.remove);
  const view = useBagView();

  const count = view.lines.reduce((n, l) => n + l.quantity, 0);

  return (
    <>
      <Header
        bagCount={hydrated ? count : 0}
        wishlistCount={hydrated ? wishlistCount : 0}
        onOpenBag={() => {
          setBagOpen(true);
        }}
      />
      <BagDrawer
        open={bagOpen}
        onOpenChange={setBagOpen}
        lines={view.lines}
        subtotal={view.subtotal}
        freeShippingThreshold={settings.freeShippingThreshold}
        onQuantityChange={setQuantity}
        onRemove={remove}
        checkoutHref={liveHref('/checkout')}
        bagHref={liveHref('/bag')}
        giftWrap={
          settings.giftWrapFee >= 0
            ? { checked: giftWrap, fee: settings.giftWrapFee, onChange: setGiftWrap }
            : undefined
        }
        paymentNote={
          settings.onlinePaymentsEnabled && settings.prepaidDiscount > 0
            ? `UPI · cards · wallets · pay online & save ${formatINR(settings.prepaidDiscount)}`
            : 'UPI · cards · wallets'
        }
      />
    </>
  );
}
