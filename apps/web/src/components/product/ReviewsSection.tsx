'use client';

import type { ProductDetail, ReviewsResponse } from '@bb/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import { api } from '@/lib/api';
import { ReviewList } from './ReviewList';

/**
 * "what she said" (section 5.3): rating summary with star bars, filter chips and review cards.
 * Only approved reviews from verified buyers of delivered orders, never invented ones. Loaded in
 * the browser (below the fold), so the cached product page shows a newly approved review at once.
 */
export function ReviewsSection({ product }: { product: ProductDetail }) {
  const [reviews, setReviews] = useState<ReviewsResponse | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    api
      .get<ReviewsResponse>(`/products/${product.id}/reviews`)
      .then((r) => {
        if (live) setReviews(r);
      })
      .catch(() => undefined)
      .finally(() => {
        if (live) setLoaded(true);
      });
    return () => {
      live = false;
    };
  }, [product.id]);
  const summary = reviews?.summary;
  const count = summary?.count ?? 0;
  return (
    <section id="reviews" aria-labelledby="reviews-title" className="reveal page-x pt-12 lg:pt-24">
      <div className="eyebrow">
        {count ? `${count} ${count === 1 ? 'review' : 'reviews'}` : 'reviews'}
      </div>
      <h2 id="reviews-title" className="h2">
        what <span className="script text-[40px] lg:text-[62px]">she</span> said
      </h2>
      {reviews && count > 0 ? (
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[300px_1fr] lg:gap-14">
          <div>
            <div className="flex items-baseline gap-3">
              <span className="text-[56px] leading-none font-light text-cocoa lg:text-[72px]">
                {reviews.summary.average.toFixed(1)}
              </span>
              <span className="muted text-[14px]">
                out of 5
                <br />
                from {count} verified {count === 1 ? 'buyer' : 'buyers'}
              </span>
            </div>
            <ul className="m-0 mt-5 flex list-none flex-col gap-1.5 p-0" aria-label="Ratings">
              {[5, 4, 3, 2, 1].map((star) => {
                const n = reviews.summary.distribution[star - 1] ?? 0;
                return (
                  <li key={star} className="flex items-center gap-2.5 text-[13px]">
                    <span className="w-10">{star} ★</span>
                    <span aria-hidden className="bar-track h-1.5 flex-1">
                      <span
                        className="bar-fill block"
                        style={{ transform: `scaleX(${count ? n / count : 0})` }}
                      />
                    </span>
                    <span className="w-6 text-right text-cocoa-700">
                      {n}
                      <span className="sr-only"> {n === 1 ? 'review' : 'reviews'}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="muted mt-5 text-[13px]">
              Bought {product.name.toLowerCase()}?{' '}
              <Link href="/account" className="text-rose underline">
                Review it from your orders
              </Link>{' '}
              once it’s delivered.
            </p>
          </div>
          <ReviewList reviews={reviews.reviews} />
        </div>
      ) : !loaded ? (
        <Skeleton className="mt-6 h-32 w-full max-w-[640px] rounded-[20px]" />
      ) : (
        <p className="muted mt-4 max-w-[520px] text-[15px] leading-[1.6]">
          No reviews yet. Reviews come from verified buyers once their order is delivered.{' '}
          <Link href="/account" className="text-rose underline">
            Review a piece you bought
          </Link>
        </p>
      )}
    </section>
  );
}
