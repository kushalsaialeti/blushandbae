/**
 * Admin orders (/api/admin/orders, orders permission) and the dashboard (/api/admin/dashboard,
 * any admin). Each dashboard panel is filled only for admins who can open that area: latest
 * orders (names, phones) need orders, catalogue health needs products, pending reviews need
 * reviews and recent content changes need content. Status changes follow section 11.3 exactly;
 * shipping needs a courier and AWB.
 */
import {
  CONTENT_KEYS,
  LOW_STOCK_THRESHOLD,
  ORDER_TRANSITIONS,
  PRODUCT_ATTENTION,
  adminOrdersQuerySchema,
  checkTransition,
  hasPermission,
  idSchema,
  orderNoteSchema,
  orderStatusUpdateSchema,
  restocksOn,
  type AdminDashboard,
  type AdminDashboardContentBlock,
  type AdminDashboardInventory,
  type AdminDashboardPayments,
  type AdminOrderDetail,
  type AdminOrderRow,
  type OrderStatus,
} from '@bb/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lt,
  lte,
  or,
  sql,
  sum,
  type SQL,
} from 'drizzle-orm';
import { Router } from 'express';
import type { Db } from '../../db/client';
import {
  orderEvents,
  orderItems,
  orders,
  paymentTransactions,
  products,
  reviews,
  stockMovements,
  users,
  variants,
} from '../../db/schema';
import { currentAdmin, requireAdmin } from '../../lib/auth';
import { HttpError, notFound, parse } from '../../lib/http';
import { addEvent, orderView, restock } from '../../services/orders';
import type { RouteContext } from '../context';
import { audit } from './audit-helpers';
import { attentionCondition } from './catalog';

type OrderRow = typeof orders.$inferSelect;

async function rowsFor(db: Db, list: OrderRow[]): Promise<AdminOrderRow[]> {
  const counts = list.length
    ? await db
        .select({ orderId: orderItems.orderId, n: sum(orderItems.quantity) })
        .from(orderItems)
        .where(
          inArray(
            orderItems.orderId,
            list.map((o) => o.id),
          ),
        )
        .groupBy(orderItems.orderId)
    : [];
  const byOrder = new Map(counts.map((c) => [c.orderId, Number(c.n ?? 0)]));
  return list.map((o) => ({
    id: o.id,
    number: o.number,
    createdAt: o.createdAt.toISOString(),
    customerName: o.customerName,
    phone: o.phone,
    status: o.status,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    total: o.total,
    itemCount: byOrder.get(o.id) ?? 0,
  }));
}

/** Start of today in India (IST, UTC+5:30). */
function startOfIstDay(now: Date): Date {
  const ist = new Date(now.getTime() + 5.5 * 3600_000);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - 5.5 * 3600_000);
}

const COUNTED: OrderStatus[] = ['confirmed', 'packed', 'shipped', 'delivered'];

async function catalogHealth(db: Db): Promise<NonNullable<AdminDashboard['catalog']>> {
  const [byStatus, ...attention] = await Promise.all([
    db.select({ status: products.status, n: count() }).from(products).groupBy(products.status),
    ...PRODUCT_ATTENTION.map((a) =>
      db
        .select({ n: count() })
        .from(products)
        .where(attentionCondition(a))
        .then(([row]) => row?.n ?? 0),
    ),
  ]);
  const n = (s: string) => byStatus.find((r) => r.status === s)?.n ?? 0;
  return {
    active: n('active'),
    draft: n('draft'),
    archived: n('archived'),
    attention: Object.fromEntries(
      PRODUCT_ATTENTION.map((a, i) => [a, attention[i] ?? 0]),
    ) as NonNullable<AdminDashboard['catalog']>['attention'],
  };
}

/** Online payments today, failed attempts today, and paid orders that were cancelled. */
async function paymentsPanel(db: Db, since: Date): Promise<AdminDashboardPayments> {
  const [[paid], [failed], refunds] = await Promise.all([
    db
      .select({ n: count(), amount: sum(paymentTransactions.amount) })
      .from(paymentTransactions)
      .where(
        and(eq(paymentTransactions.kind, 'captured'), gte(paymentTransactions.createdAt, since)),
      ),
    db
      .select({ n: count() })
      .from(paymentTransactions)
      .where(
        and(eq(paymentTransactions.kind, 'failed'), gte(paymentTransactions.createdAt, since)),
      ),
    db
      .select({
        id: orders.id,
        number: orders.number,
        total: orders.total,
        refunded: orders.amountRefunded,
      })
      .from(orders)
      .where(
        and(
          eq(orders.status, 'cancelled'),
          eq(orders.paymentMethod, 'online'),
          eq(orders.paymentStatus, 'paid'),
          lt(orders.amountRefunded, orders.total),
        ),
      )
      .orderBy(desc(orders.createdAt))
      .limit(20),
  ]);
  return {
    paidToday: { orders: paid?.n ?? 0, amount: Number(paid?.amount ?? 0) },
    failedToday: failed?.n ?? 0,
    needsRefund: refunds,
  };
}

/** Stock levels across live products, units held by unpaid orders, and the latest movements. */
async function inventoryPanel(db: Db, since: Date): Promise<AdminDashboardInventory> {
  const live = and(eq(variants.isActive, true), eq(products.status, 'active'));
  const [[levels], [reserved], [sold], movements] = await Promise.all([
    db
      .select({
        out: sql<number>`count(*) filter (where ${variants.stock} <= 0)`.mapWith(Number),
        low: sql<number>`count(*) filter (where ${variants.stock} > 0 and ${variants.stock} <= ${LOW_STOCK_THRESHOLD})`.mapWith(
          Number,
        ),
      })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(live),
    db
      .select({ n: sum(orderItems.quantity) })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(eq(orders.status, 'pending_payment')),
    db
      .select({ n: sum(orderItems.quantity) })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(gte(orders.createdAt, since), inArray(orders.status, COUNTED))),
    db
      .select({
        at: stockMovements.createdAt,
        productId: products.id,
        productName: products.name,
        variantName: variants.name,
        delta: stockMovements.delta,
        stockAfter: stockMovements.stockAfter,
        reason: stockMovements.reason,
        orderNumber: stockMovements.orderNumber,
      })
      .from(stockMovements)
      .innerJoin(variants, eq(variants.id, stockMovements.variantId))
      .innerJoin(products, eq(products.id, variants.productId))
      .orderBy(desc(stockMovements.createdAt))
      .limit(12),
  ]);
  return {
    outOfStock: levels?.out ?? 0,
    lowStock: levels?.low ?? 0,
    reservedUnpaid: Number(reserved?.n ?? 0),
    soldToday: Number(sold?.n ?? 0),
    movements: movements.map((m) => ({
      ...m,
      at: m.at.toISOString(),
    })),
  };
}

async function contentChanges(ctx: RouteContext): Promise<AdminDashboardContentBlock[]> {
  const blocks = await ctx.content.getAdmin();
  return CONTENT_KEYS.map((key) => {
    const b = blocks[key];
    // The newer of the last draft save and the last publish.
    const latest =
      b.draftSaved && (!b.published || b.draftSaved.at > b.published.at)
        ? b.draftSaved
        : b.published;
    return {
      key,
      updatedAt: latest?.at ?? null,
      updatedBy: latest?.by ?? null,
      hasUnpublishedChanges: b.hasUnpublishedChanges,
      inReview: b.review?.state === 'in_review',
      nextScheduledAt: b.schedules.find((s) => s.status === 'pending')?.runAt ?? null,
      scheduleFailed: b.schedules.some((s) => s.status === 'failed'),
      refreshFailed: b.refresh?.state === 'failed',
    };
  }).sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

export function adminDashboardRouter(ctx: RouteContext): Router {
  const r = Router();
  r.use(requireAdmin(ctx.env, ctx.db));
  r.get('/', async (req, res) => {
    const { db } = ctx;
    // Every admin lands here; each panel only for those who can open that area.
    const admin = currentAdmin(req);
    const seesOrders = hasPermission(admin, 'orders');
    const since = startOfIstDay(ctx.now());
    const [
      [today],
      [toPack],
      [toShip],
      [cod],
      low,
      latest,
      catalog,
      pending,
      content,
      payments,
      inventory,
    ] = await Promise.all([
      db
        .select({ n: count(), revenue: sum(orders.total) })
        .from(orders)
        .where(and(gte(orders.createdAt, since), inArray(orders.status, COUNTED))),
      db.select({ n: count() }).from(orders).where(eq(orders.status, 'confirmed')),
      db.select({ n: count() }).from(orders).where(eq(orders.status, 'packed')),
      db
        .select({ n: count(), amount: sum(orders.total) })
        .from(orders)
        .where(
          and(
            eq(orders.paymentMethod, 'cod'),
            eq(orders.paymentStatus, 'pending'),
            inArray(orders.status, ['confirmed', 'packed', 'shipped', 'delivered']),
          ),
        ),
      db
        .select({
          productId: products.id,
          productName: products.name,
          variantName: variants.name,
          stock: variants.stock,
        })
        .from(variants)
        .innerJoin(products, eq(products.id, variants.productId))
        .where(
          and(
            eq(variants.isActive, true),
            eq(products.status, 'active'),
            lte(variants.stock, LOW_STOCK_THRESHOLD),
          ),
        )
        .orderBy(asc(variants.stock), asc(products.name))
        .limit(10),
      seesOrders
        ? db.select().from(orders).orderBy(desc(orders.createdAt)).limit(8)
        : Promise.resolve(null),
      hasPermission(admin, 'products') ? catalogHealth(db) : Promise.resolve(null),
      hasPermission(admin, 'reviews')
        ? db
            .select({ n: count() })
            .from(reviews)
            .where(eq(reviews.status, 'pending'))
            .then(([row]) => row?.n ?? 0)
        : Promise.resolve(null),
      hasPermission(admin, 'content') ? contentChanges(ctx) : Promise.resolve(null),
      seesOrders ? paymentsPanel(db, since) : Promise.resolve(null),
      hasPermission(admin, 'products') ? inventoryPanel(db, since) : Promise.resolve(null),
    ]);
    const body: AdminDashboard = {
      today: { orders: today?.n ?? 0, revenue: Number(today?.revenue ?? 0) },
      toPack: toPack?.n ?? 0,
      toShip: toShip?.n ?? 0,
      codToCollect: { orders: cod?.n ?? 0, amount: Number(cod?.amount ?? 0) },
      lowStock: low,
      latest: latest ? await rowsFor(db, latest) : null,
      catalog,
      pendingReviews: pending,
      content,
      payments,
      inventory,
    };
    res.set('Cache-Control', 'private, no-store');
    res.json(body);
  });
  return r;
}

export function adminOrdersRouter(ctx: RouteContext): Router {
  const { db } = ctx;
  const r = Router();
  r.use(requireAdmin(ctx.env, db, 'orders'));
  r.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  async function load(id: string): Promise<OrderRow> {
    const [o] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
    if (!o) throw notFound('We couldn’t find that order.');
    return o;
  }

  async function detail(o: OrderRow): Promise<AdminOrderDetail> {
    const events = await db
      .select({
        type: orderEvents.type,
        note: orderEvents.note,
        at: orderEvents.createdAt,
        actor: users.name,
      })
      .from(orderEvents)
      .leftJoin(users, eq(users.id, orderEvents.actorId))
      .where(eq(orderEvents.orderId, o.id))
      .orderBy(asc(orderEvents.createdAt));
    const log = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.orderId, o.id))
      .orderBy(asc(paymentTransactions.createdAt));
    return {
      id: o.id,
      view: await orderView(db, o, true),
      customer: { name: o.customerName, email: o.email, phone: o.phone, userId: o.userId },
      gatewayOrderId: o.gatewayOrderId,
      gatewayPaymentId: o.gatewayPaymentId,
      amountRefunded: o.amountRefunded,
      needsRefund:
        o.paymentMethod === 'online' &&
        o.paymentStatus === 'paid' &&
        o.status === 'cancelled' &&
        o.amountRefunded < o.total,
      paymentLog: log.map((l) => ({
        at: l.createdAt.toISOString(),
        kind: l.kind,
        source: l.source,
        amount: l.amount,
        method: l.method,
        gatewayPaymentId: l.gatewayPaymentId,
        note: l.note,
      })),
      events: events.map((e) => ({
        type: e.type,
        note: e.note,
        actor: e.actor,
        at: e.at.toISOString(),
      })),
      // Online orders are confirmed by their payment, never by hand.
      nextStatuses: ORDER_TRANSITIONS[o.status].filter(
        (s) => !(o.status === 'pending_payment' && s === 'confirmed'),
      ),
    };
  }

  r.get('/', async (req, res) => {
    const q = parse(adminOrdersQuerySchema, req.query);
    const where: SQL[] = [];
    if (q.status) where.push(eq(orders.status, q.status));
    if (q.method) where.push(eq(orders.paymentMethod, q.method));
    if (q.paymentStatus) where.push(eq(orders.paymentStatus, q.paymentStatus));
    if (q.q) {
      const like = `%${q.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
      const match = or(
        ilike(orders.number, like),
        ilike(orders.customerName, like),
        ilike(orders.email, like),
        ilike(orders.phone, like),
      );
      if (match) where.push(match);
    }
    const cond = where.length ? and(...where) : undefined;
    const [list, [total]] = await Promise.all([
      db
        .select()
        .from(orders)
        .where(cond)
        .orderBy(desc(orders.createdAt))
        .limit(q.limit)
        .offset((q.page - 1) * q.limit),
      db.select({ n: count() }).from(orders).where(cond),
    ]);
    res.json({
      items: await rowsFor(db, list),
      page: q.page,
      limit: q.limit,
      total: total?.n ?? 0,
    });
  });

  r.get('/:id', async (req, res) => {
    res.json(await detail(await load(parse(idSchema, req.params.id))));
  });

  r.patch('/:id/status', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const input = parse(orderStatusUpdateSchema, req.body);
    const admin = currentAdmin(req);
    const before = await load(id);
    if (before.status === 'pending_payment' && input.status === 'confirmed') {
      throw new HttpError(
        409,
        'invalid_transition',
        'Online orders are confirmed when their payment is verified.',
      );
    }
    const check = checkTransition({
      from: before.status,
      to: input.status,
      courier: input.courier,
      awb: input.awb,
    });
    if (!check.ok) {
      throw new HttpError(
        check.code === 'courier_and_awb_required' ? 400 : 409,
        check.code,
        check.message,
      );
    }
    const to = input.status;
    await db.transaction(async (tx) => {
      // Conditional on the status we read, so two people can't move it twice.
      const done = await tx
        .update(orders)
        .set({
          status: to,
          expiresAt: null,
          ...(to === 'shipped' ? { courier: input.courier ?? null, awb: input.awb ?? null } : {}),
          // A delivered COD order has been paid in cash.
          ...(to === 'delivered' && before.paymentMethod === 'cod'
            ? { paymentStatus: 'paid' as const }
            : {}),
          ...(to === 'cancelled' && before.status === 'pending_payment'
            ? { paymentStatus: 'failed' as const }
            : {}),
        })
        .where(and(eq(orders.id, id), eq(orders.status, before.status)))
        .returning({ id: orders.id });
      if (done.length === 0) {
        throw new HttpError(409, 'conflict', 'This order just changed. Please refresh.');
      }
      if (restocksOn(to)) await restock(tx, id, to === 'rto' ? 'returned' : 'order_cancelled');
      const note =
        [
          to === 'shipped' ? `${input.courier ?? ''} · AWB ${input.awb ?? ''}` : null,
          to === 'cancelled' && before.paymentStatus === 'paid' ? 'paid online: refund due' : null,
          input.note ?? null,
        ]
          .filter(Boolean)
          .join(' · ') || null;
      await tx.insert(orderEvents).values({ orderId: id, type: to, note, actorId: admin.id });
    });
    await audit(ctx, req, 'order.status', 'order', id, {
      number: before.number,
      status: { from: before.status, to },
      ...(to === 'shipped' ? { courier: input.courier, awb: input.awb } : {}),
    });
    res.json(await detail(await load(id)));
  });

  /** Cash collected for a COD order before it is marked delivered. */
  r.patch('/:id/cod-paid', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const o = await load(id);
    if (
      o.paymentMethod !== 'cod' ||
      o.paymentStatus !== 'pending' ||
      !['shipped', 'delivered'].includes(o.status)
    ) {
      throw new HttpError(
        409,
        'not_collectable',
        'Only shipped COD orders that are unpaid can be marked collected.',
      );
    }
    await db.update(orders).set({ paymentStatus: 'paid' }).where(eq(orders.id, id));
    await addEvent(db, id, 'cod_collected');
    await audit(ctx, req, 'order.cod_paid', 'order', id, { number: o.number });
    res.json(await detail(await load(id)));
  });

  r.post('/:id/notes', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { note } = parse(orderNoteSchema, req.body);
    const o = await load(id);
    await db
      .insert(orderEvents)
      .values({ orderId: id, type: 'note', note, actorId: currentAdmin(req).id });
    await audit(ctx, req, 'order.note', 'order', id, { number: o.number });
    res.status(201).json(await detail(o));
  });

  return r;
}
