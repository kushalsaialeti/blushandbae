'use client';

import type { ProductSummary } from '@bb/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ScriptWord } from '@/components/brand/ScriptWord';
import { Button, buttonClass } from '@/components/ui/Button';
import { ProductCardSkeleton } from '@/components/ui/Skeleton';
import { api, ClientApiError } from '@/lib/api';
import { useCartStore } from '@/lib/cart';
import { useUiStore } from '@/lib/ui';
import { useWishlistStore } from '@/lib/wishlist';
import { StoreProductCard } from './StoreProductCard';

/** The product-cards endpoint takes up to 50 IDs per call. */
const CHUNK = 50;

/** Card data by product ID, kept across visits in this tab so un-hearting doesn't refetch. */
const cache = new Map<string, ProductSummary>();

/**
 * Saved products (section 3: device for guests; account sync arrives with accounts). Cards keep
 * their heart, so un-hearting removes them; "move to bag" adds the product and un-saves it.
 */
export function WishlistView() {
  const hydrated = useUiStore((s) => s.hydrated);
  const ids = useWishlistStore((s) => s.productIds);
  const dropIds = useWishlistStore((s) => s.remove);
  const add = useCartStore((s) => s.add);
  const openBag = useUiStore((s) => s.setBagOpen);
  /** The ID list whose fetch failed; cleared by "try again". */
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [, setVersion] = useState(0);

  const missingKey = ids.filter((id) => !cache.has(id)).join(',');
  const failed = missingKey !== '' && failedKey === missingKey;
  const loading = !hydrated || (missingKey !== '' && !failed);

  useEffect(() => {
    if (!hydrated || !missingKey || failedKey === missingKey) return;
    const wanted = missingKey.split(',');
    const controller = new AbortController();
    const chunks: string[][] = [];
    for (let i = 0; i < wanted.length; i += CHUNK) chunks.push(wanted.slice(i, i + CHUNK));
    Promise.all(
      chunks.map((c) =>
        api.get<{ products: ProductSummary[] }>(
          `/catalog/product-cards?ids=${c.join(',')}`,
          controller.signal,
        ),
      ),
    )
      .then((results) => {
        for (const p of results.flatMap((r) => r.products)) cache.set(p.id, p);
        // Products that are no longer sold come back missing: forget them.
        const gone = wanted.filter((id) => !cache.has(id));
        if (gone.length) dropIds(gone);
        setVersion((n) => n + 1);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!(err instanceof ClientApiError)) console.error(err);
        setFailedKey(missingKey);
      });
    return () => {
      controller.abort();
    };
  }, [hydrated, missingKey, failedKey, dropIds]);

  const items = ids.flatMap((id) => {
    const p = cache.get(id);
    return p ? [p] : [];
  });

  if (loading && items.length === 0) {
    return (
      <div className="page-x py-8 lg:py-12" aria-busy="true">
        <p className="sr-only" role="status">
          Loading your wishlist
        </p>
        <ul className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-[26px] p-0 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-10">
          {[0, 1, 2, 3].map((i) => (
            <li key={i}>
              <ProductCardSkeleton />
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (failed) {
    return (
      <div className="page-x flex flex-col items-start gap-4 py-12" role="alert">
        <p className="m-0 text-[16px]">We couldn’t load your saved pieces. Please try again.</p>
        <Button
          variant="line"
          onClick={() => {
            setFailedKey(null);
          }}
        >
          try again
        </Button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="page-x flex flex-col items-center gap-4 py-16 text-center lg:py-24">
        <p className="m-0 text-[30px] font-light tracking-[0.05em] text-cocoa">
          nothing saved <ScriptWord headingSize={30}>yet</ScriptWord>
        </p>
        <p className="muted m-0 max-w-[380px] text-[15px]">
          Tap the heart on anything you love and it waits for you here.
        </p>
        <Link href="/shop?sort=newest" className={buttonClass({ variant: 'dark' })}>
          shop new in
        </Link>
      </div>
    );
  }

  return (
    <div className="page-x py-8 lg:py-12">
      <p className="muted m-0 text-[14px]" aria-live="polite">
        {items.length} saved {items.length === 1 ? 'piece' : 'pieces'}
      </p>
      <ul className="m-0 mt-[18px] grid list-none grid-cols-2 gap-x-3 gap-y-[26px] p-0 md:grid-cols-3 lg:mt-7 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-10">
        {items.map((p, i) => {
          const variantId = p.quickAddVariantId;
          return (
            <li key={p.id} className="flex flex-col gap-3">
              <StoreProductCard
                product={p}
                priority={i < 2}
                sizes="(min-width: 1024px) 22vw, (min-width: 768px) 30vw, 50vw"
              />
              {p.stockLeft === 0 ? (
                <p className="muted m-0 text-[13px]">sold out for now</p>
              ) : variantId ? (
                <Button
                  variant="line"
                  size="sm"
                  fullWidth
                  aria-label={`Move ${p.name} to bag`}
                  onClick={() => {
                    add(variantId, 1);
                    dropIds([p.id]);
                    openBag(true);
                  }}
                >
                  move to bag
                </Button>
              ) : (
                <Link
                  href={`/products/${p.slug}`}
                  className={buttonClass({ variant: 'line', size: 'sm', fullWidth: true })}
                  aria-label={`Choose options for ${p.name}`}
                >
                  choose options
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
