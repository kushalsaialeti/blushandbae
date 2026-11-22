'use client';

import { formatINR, type ProductDetail } from '@bb/shared';
import { useCartStore } from '@/lib/cart';
import { useUiStore } from '@/lib/ui';
import { StoreProductCard } from './StoreProductCard';

/**
 * "complete the set": this item plus matching pieces from other categories. The set price is the
 * plain sum; no set discount is shown because checkout doesn't apply one.
 */
export function CompleteTheSet({ product }: { product: ProductDetail }) {
  const add = useCartStore((s) => s.add);
  const openBag = useUiStore((s) => s.setBagOpen);
  const others = product.completeTheSet;
  if (others.length === 0) return null;
  const addable = others.filter((p) => p.quickAddVariantId !== null);
  const setPrice = product.price + others.reduce((s, p) => s + p.price, 0);

  return (
    <section
      aria-labelledby="set-title"
      className="reveal page-x grid items-center gap-6 pt-12 lg:grid-cols-[4fr_8fr] lg:gap-12 lg:pt-24"
    >
      <div>
        <div className="eyebrow">goes with</div>
        <h2 id="set-title" className="h2">
          complete <span className="script text-[40px] lg:text-[62px]">the set</span>
        </h2>
        <p className="muted text-[15px] leading-[1.6]">
          {product.name} with {others.map((o) => o.name.toLowerCase()).join(' and ')}.
        </p>
        <div className="mt-4 mb-[18px] flex items-baseline gap-2.5">
          <span className="muted text-[13px]">together</span>
          <span className="price text-[24px]">{formatINR(setPrice)}</span>
        </div>
        {addable.length ? (
          <button
            type="button"
            className="btn btn-dark"
            onClick={() => {
              for (const p of addable) if (p.quickAddVariantId) add(p.quickAddVariantId, 1);
              openBag(true);
            }}
          >
            add {addable.length === 1 ? 'it' : `the ${addable.length}`} to bag
          </button>
        ) : null}
      </div>
      <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 lg:gap-5">
        {others.map((p) => (
          <li key={p.id}>
            <StoreProductCard product={p} sizes="(min-width: 1024px) 25vw, 50vw" />
          </li>
        ))}
      </ul>
    </section>
  );
}
