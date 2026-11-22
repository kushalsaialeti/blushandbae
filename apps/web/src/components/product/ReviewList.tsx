'use client';

import type { ReviewView } from '@bb/shared';
import { Star } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';

function Stars({ rating }: { rating: number }) {
  return (
    <span className="flex gap-0.5" role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden
          size={14}
          strokeWidth={1.6}
          className={cn('text-rosegold', n <= rating && 'fill-rosegold')}
        />
      ))}
    </span>
  );
}

/** Approved reviews with star filter chips. */
export function ReviewList({ reviews }: { reviews: ReviewView[] }) {
  const [star, setStar] = useState<number | null>(null);
  const stars = [5, 4, 3, 2, 1].filter((s) => reviews.some((r) => r.rating === s));
  const shown = star ? reviews.filter((r) => r.rating === star) : reviews;
  return (
    <div>
      <div role="group" aria-label="Filter reviews" className="flex flex-wrap gap-2">
        {[null, ...stars].map((s) => (
          <button
            key={s ?? 'all'}
            type="button"
            aria-pressed={star === s}
            className={cn('chip', star === s && 'on')}
            onClick={() => {
              setStar(s);
            }}
          >
            {s ? `${s} ★` : 'all'}
          </button>
        ))}
      </div>
      <ul className="m-0 mt-5 flex list-none flex-col gap-4 p-0" aria-live="polite">
        {shown.map((r) => (
          <li key={r.id} className="rounded-[20px] border border-line bg-paper p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Stars rating={r.rating} />
              <span className="text-[12px] text-cocoa-700">
                {r.author} · verified buyer
                {r.variantName ? ` · ${r.variantName}` : ''}
              </span>
            </div>
            <h3 className="mt-2 mb-0 text-[16px] font-medium">{r.title}</h3>
            <p className="m-0 mt-1 text-[15px] leading-[1.6]">{r.body}</p>
            {r.reply ? (
              <p className="m-0 mt-3 rounded-[14px] bg-blush px-4 py-2.5 text-[14px]">
                <b className="font-medium">blush &amp; bae:</b> {r.reply}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
