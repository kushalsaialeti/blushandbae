import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/PageHeader';
import { WishlistView } from '@/components/product/WishlistView';

export const metadata: Metadata = { title: 'wishlist', robots: { index: false, follow: true } };

/** Saved products (section 3). Saved on this device; the list itself renders in the browser. */
export default function WishlistPage() {
  return (
    <>
      <PageHeader id="wishlist-title" eyebrow="saved for later" before="your" script="wishlist">
        Saved on this device. Everything here is waiting for you.
      </PageHeader>
      <WishlistView />
    </>
  );
}
