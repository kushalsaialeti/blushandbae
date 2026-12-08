/**
 * Reviews (section 10): only for delivered order items, one per item, pending until an admin
 * approves. The product's rating is recomputed from approved reviews whenever one changes.
 */
import type {
  Testimonial,
  AdminReview,
  ReviewInput,
  ReviewStatus,
  ReviewView,
  ReviewsResponse,
} from '@bb/shared';
import { and, count, desc, eq, gte, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { orderItems, orders, products, reviews, users, variants } from '../db/schema';
import { conflict, HttpError, notFound } from '../lib/http';
import { isOwnImageUrl } from '../lib/media';

/** Reviews show the buyer's first name only (no surnames, no emails). */
function firstName(name: string | null): string {
  const first = name?.trim().split(/\s+/)[0]?.toLowerCase();
  return first && first.length > 0 ? first : 'verified buyer';
}

const baseSelect = {
  review: reviews,
  userName: users.name,
  variantName: orderItems.variantName,
};

function toView(row: {
  review: typeof reviews.$inferSelect;
  userName: string | null;
  variantName: string | null;
}): ReviewView {
  const r = row.review;
  return {
    id: r.id,
    rating: r.rating,
    title: r.title,
    body: r.body,
    photos: r.photos,
    author: firstName(row.userName),
    variantName: row.variantName && row.variantName !== 'default' ? row.variantName : null,
    createdAt: r.createdAt.toISOString(),
    reply: r.reply,
  };
}

export async function approvedReviews(db: Db, productId: string): Promise<ReviewsResponse> {
  const rows = await db
    .select(baseSelect)
    .from(reviews)
    .leftJoin(users, eq(users.id, reviews.userId))
    .leftJoin(orderItems, eq(orderItems.id, reviews.orderItemId))
    .where(and(eq(reviews.productId, productId), eq(reviews.status, 'approved')))
    .orderBy(desc(reviews.createdAt))
    .limit(50);
  const stars = await db
    .select({ rating: reviews.rating, n: count() })
    .from(reviews)
    .where(and(eq(reviews.productId, productId), eq(reviews.status, 'approved')))
    .groupBy(reviews.rating);
  const distribution: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let total = 0;
  let sum = 0;
  for (const s of stars) {
    if (s.rating >= 1 && s.rating <= 5) distribution[s.rating - 1] = s.n;
    total += s.n;
    sum += s.n * s.rating;
  }
  return {
    summary: {
      average: total ? Math.round((sum / total) * 10) / 10 : 0,
      count: total,
      distribution,
    },
    reviews: rows.map(toView),
  };
}

/** Keeps products.rating_avg / rating_count in step with the approved reviews. */
export async function recomputeRating(db: Db, productId: string): Promise<void> {
  const [agg] = await db
    .select({
      n: count(),
      avg: sql<string | null>`avg(${reviews.rating})::text`,
    })
    .from(reviews)
    .where(and(eq(reviews.productId, productId), eq(reviews.status, 'approved')));
  const n = agg?.n ?? 0;
  const avg = n && agg?.avg ? Math.round(Number(agg.avg) * 10) / 10 : 0;
  await db
    .update(products)
    .set({ ratingAvg: avg, ratingCount: n })
    .where(eq(products.id, productId));
}

/** Allowed photos: the shop's own Cloudinary account (uploads are signed by the API). */
function photosAllowed(photos: readonly string[], cloudName: string | undefined): boolean {
  return photos.every((p) => isOwnImageUrl(p, cloudName));
}

/** A review from the signed-in buyer of a delivered order item. New reviews are pending. */
export async function createReview(
  db: Db,
  userId: string,
  input: ReviewInput,
  cloudName?: string,
): Promise<ReviewView> {
  if (!photosAllowed(input.photos, cloudName)) {
    throw new HttpError(400, 'validation', 'Photos must be uploaded through the site.');
  }
  const [item] = await db
    .select({ item: orderItems, productId: variants.productId, status: orders.status })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(variants, eq(variants.id, orderItems.variantId))
    .where(and(eq(orderItems.id, input.orderItemId), eq(orders.userId, userId)))
    .limit(1);
  if (!item) throw notFound('We couldn’t find that piece in your orders.');
  if (item.status !== 'delivered') {
    throw new HttpError(
      409,
      'not_delivered',
      'You can review a piece once its order has been delivered.',
    );
  }
  const [row] = await db
    .insert(reviews)
    .values({
      productId: item.productId,
      userId,
      orderItemId: item.item.id,
      rating: input.rating,
      title: input.title,
      body: input.body,
      photos: input.photos,
      status: 'pending',
    })
    .onConflictDoNothing({ target: reviews.orderItemId })
    .returning();
  if (!row) throw conflict('You’ve already reviewed this piece.', 'already_reviewed');
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId));
  return toView({ review: row, userName: u?.name ?? null, variantName: item.item.variantName });
}

export async function adminReviews(
  db: Db,
  status: ReviewStatus | undefined,
  page: number,
  limit: number,
): Promise<{ items: AdminReview[]; total: number }> {
  const where = status ? eq(reviews.status, status) : undefined;
  const [rows, [totalRow]] = await Promise.all([
    db
      .select({
        ...baseSelect,
        productName: products.name,
        orderNumber: orders.number,
      })
      .from(reviews)
      .innerJoin(products, eq(products.id, reviews.productId))
      .leftJoin(users, eq(users.id, reviews.userId))
      .leftJoin(orderItems, eq(orderItems.id, reviews.orderItemId))
      .leftJoin(orders, eq(orders.id, orderItems.orderId))
      .where(where)
      .orderBy(desc(reviews.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ n: count() }).from(reviews).where(where),
  ]);
  return {
    items: rows.map((r) => ({
      ...toView(r),
      status: r.review.status,
      productId: r.review.productId,
      productName: r.productName,
      orderNumber: r.orderNumber,
    })),
    total: totalRow?.n ?? 0,
  };
}

export async function moderateReview(
  db: Db,
  id: string,
  patch: { status?: ReviewStatus | undefined; reply?: string | null | undefined },
): Promise<{ before: typeof reviews.$inferSelect; after: typeof reviews.$inferSelect }> {
  const [before] = await db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
  if (!before) throw notFound('We couldn’t find that review.');
  const [after] = await db
    .update(reviews)
    .set({
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.reply === undefined ? {} : { reply: patch.reply }),
    })
    .where(eq(reviews.id, id))
    .returning();
  if (!after) throw notFound('We couldn’t find that review.');
  if (before.status !== after.status) await recomputeRating(db, after.productId);
  return { before, after };
}

/** Newest approved reviews with at least `minRating` stars, on products the shop shows. */
export async function testimonials(
  db: Db,
  minRating: number,
  limit: number,
): Promise<Testimonial[]> {
  const rows = await db
    .select({
      review: reviews,
      userName: users.name,
      productName: products.name,
      productSlug: products.slug,
    })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .leftJoin(users, eq(users.id, reviews.userId))
    .where(
      and(
        eq(reviews.status, 'approved'),
        gte(reviews.rating, minRating),
        eq(products.status, 'active'),
      ),
    )
    .orderBy(desc(reviews.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.review.id,
    rating: r.review.rating,
    title: r.review.title,
    body: r.review.body,
    author: firstName(r.userName),
    product: { name: r.productName, slug: r.productSlug },
  }));
}
