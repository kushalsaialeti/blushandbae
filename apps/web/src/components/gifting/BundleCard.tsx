'use client';

import { formatINR, type BundleView } from '@bb/shared';
import Image from '@/components/ui/Image';
import Link from 'next/link';
import { Placeholder, toneFor } from '@/components/brand/Placeholder';
import { Button } from '@/components/ui/Button';
import { addToBag } from '@/lib/bag-actions';

/** A ready-made bundle: what's inside, price, MRP and "you save ₹x" (section 5.4). */
export function BundleCard({ bundle, priority }: { bundle: BundleView; priority?: boolean }) {
  const p = bundle.product;
  const save = p.mrp - p.price;
  const variantId = p.quickAddVariantId;
  const image = p.images[0];
  const soldOut = p.stockLeft <= 0;
  return (
    <article className="card rise flex flex-col gap-3">
      <Link
        href={`/products/${p.slug}`}
        className="relative block aspect-square overflow-hidden rounded-[200px_200px_18px_18px]"
        tabIndex={-1}
        aria-hidden
      >
        {image ? (
          <Image
            src={image}
            alt=""
            fill
            sizes="(min-width: 1024px) 30vw, 90vw"
            preload={priority}
            className="object-cover"
          />
        ) : (
          <Placeholder tone={toneFor(p.id)} className="absolute inset-0" />
        )}
        {bundle.occasions[0] ? (
          <span className="badge absolute top-4 left-4 bg-paper">{bundle.occasions[0]}</span>
        ) : null}
      </Link>
      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-[20px] font-normal tracking-[0.03em]">
          <Link href={`/products/${p.slug}`}>{p.name.toLowerCase()}</Link>
        </h3>
        <p className="m-0 text-[13px] text-cocoa-700">{bundle.inside}</p>
        <p className="m-0 flex flex-wrap items-baseline gap-2">
          <span className="price text-[17px]">{formatINR(p.price)}</span>
          {save > 0 ? (
            <>
              <span className="mrp">
                <span className="sr-only">MRP </span>
                {formatINR(p.mrp)}
              </span>
              <span className="off">you save {formatINR(save)}</span>
            </>
          ) : null}
        </p>
        {variantId && !soldOut ? (
          <Button
            variant="dark"
            size="sm"
            className="mt-2 self-start"
            onClick={(e) => {
              addToBag(
                {
                  variantId,
                  productId: p.id,
                  name: p.name,
                  price: p.price,
                  quantity: 1,
                  category: 'hampers',
                },
                { from: e.currentTarget, image: p.images[0] ?? null },
              );
            }}
          >
            add to bag<span className="sr-only">: {p.name}</span>
          </Button>
        ) : (
          <p className="muted m-0 mt-2 text-[13px]">{soldOut ? 'sold out for now' : ''}</p>
        )}
      </div>
    </article>
  );
}
