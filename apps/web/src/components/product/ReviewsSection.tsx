import type { ProductDetail } from '@bb/shared';

/**
 * "what she said". Reviews come only from verified buyers of delivered orders (Phase 6); until a
 * product has approved reviews this says so instead of showing invented ones.
 */
export function ReviewsSection({ product }: { product: ProductDetail }) {
  const rating = product.rating;
  return (
    <section id="reviews" aria-labelledby="reviews-title" className="reveal page-x pt-12 lg:pt-24">
      <div className="eyebrow">{rating ? `${rating.count} reviews` : 'reviews'}</div>
      <h2 id="reviews-title" className="h2">
        what <span className="script text-[40px] lg:text-[62px]">she</span> said
      </h2>
      {rating ? (
        <div className="mt-6 flex items-baseline gap-3">
          <span className="text-[56px] leading-none font-light text-cocoa lg:text-[72px]">
            {rating.average.toFixed(1)}
          </span>
          <span className="muted text-[14px]">
            out of 5
            <br />
            from {rating.count} verified {rating.count === 1 ? 'buyer' : 'buyers'}
          </span>
        </div>
      ) : (
        <p className="muted mt-4 max-w-[520px] text-[15px] leading-[1.6]">
          No reviews yet. Reviews come from verified buyers once their order is delivered.
        </p>
      )}
    </section>
  );
}
