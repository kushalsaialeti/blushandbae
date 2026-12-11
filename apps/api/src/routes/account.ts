/**
 * The signed-in customer's account (/api/me): orders, addresses, wishlist, profile, password and
 * reviews. Every request re-reads the customer, so a disabled account or a password change (token
 * version bump) is rejected at once.
 */
import {
  addressSchema,
  changePasswordSchema,
  idSchema,
  orderNumberSchema,
  otpRequestSchema,
  otpVerifySchema,
  OTP_RESEND_S,
  OTP_TTL_S,
  pagingSchema,
  profileSchema,
  reviewSchema,
  wishlistItemSchema,
  wishlistMergeSchema,
  type AccountOrderDetail,
  type AccountOrderSummary,
  type AddressInput,
  type OtpRequestResponse,
  type Paged,
  type SavedAddress,
} from '@bb/shared';
import { and, asc, count, desc, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import { Router, type Request } from 'express';
import type { Db } from '../db/client';
import {
  addresses,
  categories,
  orderItems,
  orders,
  products,
  reviews,
  users,
  variants,
  wishlistItems,
} from '../db/schema';
import {
  currentCustomer,
  hashPassword,
  issueSession,
  requireCustomer,
  revokeAllSessions,
  verifyPassword,
} from '../lib/auth';
import { conflict, HttpError, notFound, parse, unauthorized } from '../lib/http';
import { limiter } from '../lib/rate-limit';
import { requireAuthMethod } from '../services/auth-methods';
import { orderView } from '../services/orders';
import { issueOtp, OtpSendError, verifyOtp } from '../services/otp';
import { isUniqueViolation, publicUser, retireResetLinks } from './auth';
import { createReview } from '../services/reviews';
import type { RouteContext } from './context';

type UserRow = typeof users.$inferSelect;
const MAX_ADDRESSES = 20;

const me = new WeakMap<Request, UserRow>();
function user(req: Request): UserRow {
  const u = me.get(req);
  if (!u) throw unauthorized();
  return u;
}

function addressView(a: typeof addresses.$inferSelect): SavedAddress {
  return {
    id: a.id,
    name: a.name,
    phone: a.phone,
    line1: a.line1,
    line2: a.line2,
    city: a.city,
    state: a.state,
    pincode: a.pincode,
    isDefault: a.isDefault,
  };
}

async function listAddresses(db: Db, userId: string): Promise<SavedAddress[]> {
  const rows = await db
    .select()
    .from(addresses)
    .where(eq(addresses.userId, userId))
    .orderBy(desc(addresses.isDefault), desc(addresses.createdAt));
  return rows.map(addressView);
}

async function wishlistIds(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .select({ id: wishlistItems.productId })
    .from(wishlistItems)
    .where(eq(wishlistItems.userId, userId))
    .orderBy(desc(wishlistItems.createdAt));
  return rows.map((r) => r.id);
}

/** Only products a shopper can see can be saved. */
async function visibleProductIds(db: Db, ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: products.id })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .where(
      and(
        inArray(products.id, [...ids]),
        eq(products.status, 'active'),
        eq(categories.isVisible, true),
      ),
    );
  const found = new Set(rows.map((r) => r.id));
  return ids.filter((id) => found.has(id));
}

export function accountRouter(ctx: RouteContext): Router {
  const { db, env } = ctx;
  const r = Router();

  r.use(requireCustomer(env, db));
  r.use(async (req, _res, next) => {
    const principal = currentCustomer(req);
    const [u] = principal
      ? await db.select().from(users).where(eq(users.id, principal.id)).limit(1)
      : [];
    if (
      !principal ||
      u?.role !== 'customer' ||
      u.status !== 'active' ||
      u.tokenVersion !== principal.tokenVersion
    ) {
      next(unauthorized('Your session has ended. Please sign in again.', 'session_expired'));
      return;
    }
    me.set(req, u);
    next();
  });
  r.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  // ---------- orders ----------

  r.get('/orders', async (req, res) => {
    const u = user(req);
    const { page, limit } = parse(pagingSchema, req.query);
    const [rows, [totalRow]] = await Promise.all([
      db
        .select()
        .from(orders)
        .where(eq(orders.userId, u.id))
        .orderBy(desc(orders.createdAt))
        .limit(limit)
        .offset((page - 1) * limit),
      db.select({ n: count() }).from(orders).where(eq(orders.userId, u.id)),
    ]);
    const items = rows.length
      ? await db
          .select({
            orderId: orderItems.orderId,
            name: orderItems.productName,
            quantity: orderItems.quantity,
          })
          .from(orderItems)
          .where(
            inArray(
              orderItems.orderId,
              rows.map((o) => o.id),
            ),
          )
          .orderBy(asc(orderItems.productName))
      : [];
    const body: Paged<AccountOrderSummary> = {
      items: rows.map((o) => {
        const mine = items.filter((i) => i.orderId === o.id);
        return {
          number: o.number,
          status: o.status,
          paymentMethod: o.paymentMethod,
          createdAt: o.createdAt.toISOString(),
          total: o.total,
          itemCount: mine.reduce((n, i) => n + i.quantity, 0),
          preview: mine.slice(0, 3).map((i) => i.name),
        };
      }),
      page,
      limit,
      total: totalRow?.n ?? 0,
    };
    res.json(body);
  });

  r.get('/orders/:number', async (req, res) => {
    const u = user(req);
    const number = parse(orderNumberSchema, req.params.number);
    const [o] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.number, number), eq(orders.userId, u.id)))
      .limit(1);
    if (!o) throw notFound('We couldn’t find that order.');
    let reviewable: AccountOrderDetail['reviewable'] = [];
    if (o.status === 'delivered') {
      const rows = await db
        .select({
          item: orderItems,
          productId: products.id,
          slug: products.slug,
          productStatus: products.status,
          review: { status: reviews.status, rating: reviews.rating },
        })
        .from(orderItems)
        .innerJoin(variants, eq(variants.id, orderItems.variantId))
        .innerJoin(products, eq(products.id, variants.productId))
        .leftJoin(reviews, eq(reviews.orderItemId, orderItems.id))
        .where(eq(orderItems.orderId, o.id))
        .orderBy(asc(orderItems.productName));
      reviewable = rows.map((row) => ({
        orderItemId: row.item.id,
        productId: row.productId,
        productSlug: row.productStatus === 'active' ? row.slug : null,
        productName: row.item.productName,
        variantName: row.item.variantName,
        review: row.review?.status
          ? { status: row.review.status, rating: row.review.rating }
          : null,
      }));
    }
    const body: AccountOrderDetail = { order: await orderView(db, o, true), reviewable };
    res.json(body);
  });

  // ---------- addresses ----------

  r.get('/addresses', async (req, res) => {
    res.json({ addresses: await listAddresses(db, user(req).id) });
  });

  async function saveAddress(userId: string, input: AddressInput, id: string | null) {
    await db.transaction(async (tx) => {
      const [{ n } = { n: 0 }] = await tx
        .select({ n: count() })
        .from(addresses)
        .where(
          id
            ? and(eq(addresses.userId, userId), ne(addresses.id, id))
            : eq(addresses.userId, userId),
        );
      if (!id && n >= MAX_ADDRESSES) {
        throw new HttpError(409, 'too_many', `You can save up to ${MAX_ADDRESSES} addresses.`);
      }
      // The first address is the default; one default at a time.
      const makeDefault = input.isDefault || n === 0;
      if (makeDefault) {
        await tx
          .update(addresses)
          .set({ isDefault: false })
          .where(and(eq(addresses.userId, userId), eq(addresses.isDefault, true)));
      }
      const values = {
        name: input.name,
        phone: input.phone,
        line1: input.line1,
        line2: input.line2 ?? null,
        city: input.city,
        state: input.state,
        pincode: input.pincode,
        isDefault: makeDefault,
      };
      if (id) {
        const done = await tx
          .update(addresses)
          .set(values)
          .where(and(eq(addresses.id, id), eq(addresses.userId, userId)))
          .returning({ id: addresses.id });
        if (done.length === 0) throw notFound('We couldn’t find that address.');
      } else {
        await tx.insert(addresses).values({ ...values, userId });
      }
    });
  }

  r.post('/addresses', async (req, res) => {
    const u = user(req);
    await saveAddress(u.id, parse(addressSchema, req.body), null);
    res.status(201).json({ addresses: await listAddresses(db, u.id) });
  });

  r.put('/addresses/:id', async (req, res) => {
    const u = user(req);
    const id = parse(idSchema, req.params.id);
    await saveAddress(u.id, parse(addressSchema, req.body), id);
    res.json({ addresses: await listAddresses(db, u.id) });
  });

  r.delete('/addresses/:id', async (req, res) => {
    const u = user(req);
    const id = parse(idSchema, req.params.id);
    await db.transaction(async (tx) => {
      const [gone] = await tx
        .delete(addresses)
        .where(and(eq(addresses.id, id), eq(addresses.userId, u.id)))
        .returning();
      if (!gone) throw notFound('We couldn’t find that address.');
      if (gone.isDefault) {
        const [next] = await tx
          .select({ id: addresses.id })
          .from(addresses)
          .where(eq(addresses.userId, u.id))
          .orderBy(desc(addresses.createdAt))
          .limit(1);
        if (next)
          await tx.update(addresses).set({ isDefault: true }).where(eq(addresses.id, next.id));
      }
    });
    res.json({ addresses: await listAddresses(db, u.id) });
  });

  // ---------- wishlist ----------

  r.get('/wishlist', async (req, res) => {
    res.json({ productIds: await wishlistIds(db, user(req).id) });
  });

  r.post('/wishlist', async (req, res) => {
    const u = user(req);
    const { productId } = parse(wishlistItemSchema, req.body);
    const [ok] = await visibleProductIds(db, [productId]);
    if (!ok) throw notFound('We couldn’t find that product.');
    await db.insert(wishlistItems).values({ userId: u.id, productId }).onConflictDoNothing();
    res.json({ productIds: await wishlistIds(db, u.id) });
  });

  r.delete('/wishlist/:productId', async (req, res) => {
    const u = user(req);
    const productId = parse(idSchema, req.params.productId);
    await db
      .delete(wishlistItems)
      .where(and(eq(wishlistItems.userId, u.id), eq(wishlistItems.productId, productId)));
    res.json({ productIds: await wishlistIds(db, u.id) });
  });

  /** Sign-in: the device's guest wishlist joins the account's (section 13, Phase 6). */
  r.post('/wishlist/merge', async (req, res) => {
    const u = user(req);
    const { productIds } = parse(wishlistMergeSchema, req.body);
    const ok = await visibleProductIds(db, [...new Set(productIds)]);
    if (ok.length) {
      await db
        .insert(wishlistItems)
        .values(ok.map((productId) => ({ userId: u.id, productId })))
        .onConflictDoNothing();
    }
    res.json({ productIds: await wishlistIds(db, u.id) });
  });

  // ---------- profile & password ----------

  r.patch('/profile', async (req, res) => {
    const u = user(req);
    const input = parse(profileSchema, req.body);
    const phone = input.phone ?? null;
    const [updated] = await db
      .update(users)
      // A different number is unproven again (it can't sign in until verified).
      .set(
        phone === u.phone
          ? { name: input.name }
          : { name: input.name, phone, phoneVerifiedAt: null },
      )
      .where(eq(users.id, u.id))
      .returning();
    res.json({ user: publicUser(updated ?? u) });
  });

  // ---------- verify a mobile number (so it can sign in) ----------

  const otpLimit = limiter(ctx.rateLimits.auth, { store: { db, name: 'phone-verify' } });
  const phoneOn = requireAuthMethod(ctx, 'phoneOtp');

  r.post('/phone/otp', otpLimit, phoneOn, async (req, res) => {
    const u = user(req);
    const { phone } = parse(otpRequestSchema, req.body);
    const [owner] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.phone, phone), isNotNull(users.phoneVerifiedAt), ne(users.id, u.id)))
      .limit(1);
    if (owner) throw conflict('This number is already verified on another account.', 'phone_taken');
    const code = await issueOtp(db, env, {
      phone,
      purpose: 'verify',
      userId: u.id,
      now: ctx.now(),
    });
    try {
      await ctx.otp.send(phone, code);
    } catch (err: unknown) {
      if (!(err instanceof OtpSendError)) throw err;
      ctx.logger.error({ reason: err.message }, 'verification code not sent');
      throw new HttpError(
        502,
        'otp_send_failed',
        'We couldn’t send your code just now. Please try again in a moment.',
      );
    }
    const body: OtpRequestResponse = { ok: true, expiresIn: OTP_TTL_S, resendIn: OTP_RESEND_S };
    res.json(body);
  });

  r.post('/phone/verify', otpLimit, phoneOn, async (req, res) => {
    const u = user(req);
    const { phone, code } = parse(otpVerifySchema, req.body);
    const ok = await verifyOtp(db, env, {
      phone,
      purpose: 'verify',
      userId: u.id,
      code,
      now: ctx.now(),
    });
    if (!ok) {
      throw new HttpError(400, 'invalid_code', 'That code isn’t right or has expired.', {
        code: ['That code isn’t right or has expired.'],
      });
    }
    try {
      const [updated] = await db
        .update(users)
        .set({ phone, phoneVerifiedAt: ctx.now() })
        .where(eq(users.id, u.id))
        .returning();
      res.json({ user: publicUser(updated ?? u) });
    } catch (err: unknown) {
      if (isUniqueViolation(err)) {
        throw conflict('This number is already verified on another account.', 'phone_taken');
      }
      throw err;
    }
  });

  r.post(
    '/password',
    limiter(ctx.rateLimits.auth, { store: { db, name: 'password' } }),
    async (req, res) => {
      const u = user(req);
      const input = parse(changePasswordSchema, req.body);
      if (u.passwordHash === null) {
        throw new HttpError(
          400,
          'no_password',
          'Your account signs in with Google or your mobile number, so there’s no password to change.',
        );
      }
      if (!(await verifyPassword(input.currentPassword, u.passwordHash))) {
        throw new HttpError(400, 'wrong_password', 'Your current password isn’t right.', {
          currentPassword: ['Your current password isn’t right.'],
        });
      }
      const passwordHash = await hashPassword(input.newPassword);
      const [updated] = await db
        .update(users)
        .set({ passwordHash, tokenVersion: sql`${users.tokenVersion} + 1` })
        .where(eq(users.id, u.id))
        .returning();
      if (!updated) throw unauthorized();
      // Every other device is signed out; this one gets a fresh session.
      await revokeAllSessions(db, u.id, 'customer');
      // An old "forgot password" link must not undo the change.
      await retireResetLinks(db, u.id, ctx.now());
      await issueSession(res, env, db, 'customer', updated);
      res.json({ ok: true });
    },
  );

  // ---------- reviews ----------

  r.post(
    '/reviews',
    limiter(ctx.rateLimits.reviews, { store: { db, name: 'reviews' } }),
    async (req, res) => {
      const u = user(req);
      const review = await createReview(
        db,
        u.id,
        parse(reviewSchema, req.body),
        env.CLOUDINARY_CLOUD_NAME,
      );
      res.status(201).json({ review, status: 'pending' });
    },
  );

  return r;
}
