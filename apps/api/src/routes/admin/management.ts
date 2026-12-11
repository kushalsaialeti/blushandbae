/**
 * Admin settings (settings), coupons (coupons), customers (customers), and, for the super admin
 * only, the team (3-admin cap, section 11.4) and the audit log.
 */
import {
  AUTH_METHODS,
  AUTH_METHOD_LABELS,
  MAX_ACTIVE_ADMINS,
  authSettingsSchema,
  checkoutSettingsSchema,
  couponFormSchema,
  customerUpdateSchema,
  idSchema,
  pagingSchema,
  teamMemberCreateSchema,
  teamMemberUpdateSchema,
  type AdminCoupon,
  type AdminCustomer,
  type AuditEntry,
  type AuthSettings,
  type CheckoutSettings,
  type TeamMember,
  type TeamResponse,
} from '@bb/shared';
import { and, asc, count, desc, eq, ilike, inArray, or, sql, sum } from 'drizzle-orm';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { Db } from '../../db/client';
import { auditLogs, coupons, orders, settings, users } from '../../db/schema';
import { currentAdmin, hashPassword, requireAdmin, requireSuperAdmin } from '../../lib/auth';
import { conflict, HttpError, notFound, parse } from '../../lib/http';
import { authMethods } from '../../services/auth-methods';
import type { RouteContext } from '../context';
import { audit, changes, isUniqueViolation } from './audit-helpers';

const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
};

// ---------- settings ----------

export function adminSettingsRouter(ctx: RouteContext): Router {
  const r = Router();
  r.use(requireAdmin(ctx.env, ctx.db, 'settings'), noStore);

  r.get('/checkout', async (_req, res) => {
    res.json({ settings: await ctx.settings.getCheckout() });
  });

  /** Rejects turning off both payment methods; audits only the keys that changed. */
  r.put('/checkout', async (req, res) => {
    const next = parse(checkoutSettingsSchema, req.body);
    const before = await ctx.settings.getCheckout();
    await ctx.db
      .insert(settings)
      .values({ id: 1, checkout: next, updatedBy: currentAdmin(req).id })
      .onConflictDoUpdate({
        target: settings.id,
        set: { checkout: next, updatedAt: new Date(), updatedBy: currentAdmin(req).id },
      });
    // Checkout reads the new rules on the very next quote.
    ctx.settings.clearCache();
    const keys = Object.keys(next) as (keyof CheckoutSettings)[];
    await audit(ctx, req, 'settings.checkout', 'settings', '1', changes(before, next, keys));
    res.json({ settings: next });
  });

  /** Customer sign-in methods: what's switched on, what the server is set up for, what's live. */
  r.get('/auth', async (_req, res) => {
    res.json(await authMethods(ctx));
  });

  /**
   * Switches sign-in methods on or off (at least one stays on). A method can't be switched on
   * before the server is set up for it (Google keys, a WhatsApp sender).
   */
  r.put('/auth', async (req, res) => {
    const next = parse(authSettingsSchema, req.body);
    const { settings: before, configured } = await authMethods(ctx);
    for (const m of AUTH_METHODS) {
      if (next[m] && !before[m] && !configured[m]) {
        throw new HttpError(
          422,
          'not_configured',
          m === 'google'
            ? 'Google sign-in needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET set on the server first.'
            : m === 'phoneOtp'
              ? 'Mobile sign-in needs the WhatsApp sender (OTP_PROVIDER=whatsapp and its keys) set on the server first.'
              : `${AUTH_METHOD_LABELS[m]} can’t be switched on.`,
          { [m]: ['Not set up on the server yet.'] },
        );
      }
    }
    await ctx.db
      .insert(settings)
      .values({
        id: 1,
        checkout: await ctx.settings.getCheckout(),
        auth: next,
        updatedBy: currentAdmin(req).id,
      })
      .onConflictDoUpdate({
        target: settings.id,
        set: { auth: next, updatedAt: new Date(), updatedBy: currentAdmin(req).id },
      });
    ctx.settings.clearCache();
    await audit(
      ctx,
      req,
      'settings.auth',
      'settings',
      '1',
      changes<AuthSettings>(before, next, AUTH_METHODS),
    );
    res.json(await authMethods(ctx));
  });
  return r;
}

// ---------- coupons ----------

function couponView(c: typeof coupons.$inferSelect): AdminCoupon {
  return {
    id: c.id,
    code: c.code,
    type: c.type,
    value: c.value,
    maxDiscount: c.maxDiscount,
    minOrder: c.minOrder,
    maxUses: c.maxUses,
    usedCount: c.usedCount,
    maxUsesPerCustomer: c.maxUsesPerCustomer,
    firstOrderOnly: c.firstOrderOnly,
    startsAt: c.startsAt?.toISOString() ?? null,
    endsAt: c.endsAt?.toISOString() ?? null,
    isActive: c.isActive,
  };
}

export function adminCouponsRouter(ctx: RouteContext): Router {
  const { db } = ctx;
  const r = Router();
  r.use(requireAdmin(ctx.env, db, 'coupons'), noStore);

  const list = async () =>
    (await db.select().from(coupons).orderBy(desc(coupons.isActive), asc(coupons.code))).map(
      couponView,
    );

  r.get('/', async (_req, res) => {
    res.json({ coupons: await list() });
  });

  r.post('/', async (req, res) => {
    const input = parse(couponFormSchema, req.body);
    try {
      const [row] = await db.insert(coupons).values(input).returning({ id: coupons.id });
      await audit(ctx, req, 'coupon.create', 'coupon', row?.id ?? null, { code: input.code });
    } catch (err: unknown) {
      if (isUniqueViolation(err)) throw conflict(`${input.code} already exists.`, 'code_taken');
      throw err;
    }
    res.status(201).json({ coupons: await list() });
  });

  r.put('/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const input = parse(couponFormSchema, req.body);
    const [before] = await db.select().from(coupons).where(eq(coupons.id, id)).limit(1);
    if (!before) throw notFound('We couldn’t find that coupon.');
    try {
      await db.update(coupons).set(input).where(eq(coupons.id, id));
    } catch (err: unknown) {
      if (isUniqueViolation(err)) throw conflict(`${input.code} already exists.`, 'code_taken');
      throw err;
    }
    await audit(ctx, req, 'coupon.update', 'coupon', id, {
      code: input.code,
      ...changes(couponView(before), couponView({ ...before, ...input }), [
        'code',
        'type',
        'value',
        'maxDiscount',
        'minOrder',
        'maxUses',
        'maxUsesPerCustomer',
        'firstOrderOnly',
        'startsAt',
        'endsAt',
        'isActive',
      ]),
    });
    res.json({ coupons: await list() });
  });

  r.delete('/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const done = await db
      .delete(coupons)
      .where(eq(coupons.id, id))
      .returning({ code: coupons.code });
    if (done.length === 0) throw notFound('We couldn’t find that coupon.');
    await audit(ctx, req, 'coupon.delete', 'coupon', id, { code: done[0]?.code });
    res.json({ coupons: await list() });
  });
  return r;
}

// ---------- customers ----------

const customersQuery = pagingSchema.extend({ q: z.string().trim().max(80).optional() });

export function adminCustomersRouter(ctx: RouteContext): Router {
  const { db } = ctx;
  const r = Router();
  r.use(requireAdmin(ctx.env, db, 'customers'), noStore);

  async function view(
    ids: string[],
    rows: (typeof users.$inferSelect)[],
  ): Promise<AdminCustomer[]> {
    const stats = ids.length
      ? await db
          .select({
            userId: orders.userId,
            n: count(),
            rto: sql<number>`count(*) filter (where ${orders.status} = 'rto')`.mapWith(Number),
            paid: sum(
              sql`case when ${orders.paymentStatus} = 'paid' then ${orders.total} else 0 end`,
            ),
          })
          .from(orders)
          .where(inArray(orders.userId, ids))
          .groupBy(orders.userId)
      : [];
    const byUser = new Map(stats.map((s) => [s.userId, s]));
    return rows.map((u) => {
      const s = byUser.get(u.id);
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        createdAt: u.createdAt.toISOString(),
        orders: s?.n ?? 0,
        rtoCount: s?.rto ?? 0,
        amountPaid: Number(s?.paid ?? 0),
        codBlocked: u.codBlocked,
      };
    });
  }

  r.get('/', async (req, res) => {
    const q = parse(customersQuery, req.query);
    const search = q.q
      ? or(
          ilike(users.name, `%${q.q}%`),
          ilike(users.email, `%${q.q}%`),
          ilike(users.phone, `%${q.q}%`),
        )
      : undefined;
    const cond = and(eq(users.role, 'customer'), search);
    const [rows, [total]] = await Promise.all([
      db
        .select()
        .from(users)
        .where(cond)
        .orderBy(desc(users.createdAt))
        .limit(q.limit)
        .offset((q.page - 1) * q.limit),
      db.select({ n: count() }).from(users).where(cond),
    ]);
    res.json({
      items: await view(
        rows.map((u) => u.id),
        rows,
      ),
      page: q.page,
      limit: q.limit,
      total: total?.n ?? 0,
    });
  });

  r.patch('/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { codBlocked } = parse(customerUpdateSchema, req.body);
    const [row] = await db
      .update(users)
      .set({ codBlocked })
      .where(and(eq(users.id, id), eq(users.role, 'customer')))
      .returning();
    if (!row) throw notFound('We couldn’t find that customer.');
    await audit(ctx, req, 'customer.cod_block', 'customer', id, { email: row.email, codBlocked });
    const [customer] = await view([id], [row]);
    res.json({ customer });
  });
  return r;
}

// ---------- team (super admin only) ----------

function member(u: typeof users.$inferSelect): TeamMember {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    status: u.status,
    permissions: u.permissions,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

async function team(db: Db): Promise<TeamResponse> {
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.role, 'admin'))
    .orderBy(asc(users.createdAt));
  const active = rows.filter((u) => u.status === 'active').length;
  return {
    admins: rows.map(member),
    limit: MAX_ACTIVE_ADMINS,
    active,
    slotsLeft: Math.max(0, MAX_ACTIVE_ADMINS - active),
  };
}

/**
 * Takes the cap lock for the rest of the transaction and refuses when every slot is used, so two
 * simultaneous creations can't both get the last slot.
 */
async function claimSlot(tx: Db): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('bb:admin-cap'))`);
  const [row] = await tx
    .select({ n: count() })
    .from(users)
    .where(and(eq(users.role, 'admin'), eq(users.status, 'active')));
  if ((row?.n ?? 0) >= MAX_ACTIVE_ADMINS) {
    throw new HttpError(
      409,
      'admin_cap',
      `All ${MAX_ACTIVE_ADMINS} admin slots are in use. Disable someone to free a slot.`,
    );
  }
}

export function adminTeamRouter(ctx: RouteContext): Router {
  const { db } = ctx;
  const r = Router();
  r.use(requireAdmin(ctx.env, db), requireSuperAdmin(), noStore);

  r.get('/', async (_req, res) => {
    res.json(await team(db));
  });

  r.post('/', async (req, res) => {
    const input = parse(teamMemberCreateSchema, req.body);
    const passwordHash = await hashPassword(input.password);
    let id: string | null;
    try {
      id = await db.transaction(async (tx) => {
        await claimSlot(tx);
        const [row] = await tx
          .insert(users)
          .values({
            name: input.name,
            email: input.email,
            passwordHash,
            role: 'admin',
            permissions: [...new Set(input.permissions)],
          })
          .returning({ id: users.id });
        return row?.id ?? null;
      });
    } catch (err: unknown) {
      if (isUniqueViolation(err)) {
        throw conflict('That email already has an account here.', 'email_taken');
      }
      throw err;
    }
    await audit(ctx, req, 'team.create', 'admin', id, {
      email: input.email,
      permissions: input.permissions,
    });
    res.status(201).json(await team(db));
  });

  /** Disable, permission change or password reset signs that admin out everywhere at once. */
  r.patch('/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const input = parse(teamMemberUpdateSchema, req.body);
    const [before] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.role, 'admin')))
      .limit(1);
    if (!before) throw notFound('We couldn’t find that admin.');
    const enabling = input.status === 'active' && before.status !== 'active';
    const signOut =
      (input.status === 'disabled' && before.status !== 'disabled') ||
      input.password !== undefined ||
      (input.permissions !== undefined &&
        JSON.stringify([...input.permissions].sort()) !==
          JSON.stringify([...before.permissions].sort()));
    const passwordHash = input.password ? await hashPassword(input.password) : undefined;
    await db.transaction(async (tx) => {
      if (enabling) await claimSlot(tx);
      await tx
        .update(users)
        .set({
          ...(input.name ? { name: input.name } : {}),
          ...(input.permissions ? { permissions: [...new Set(input.permissions)] } : {}),
          ...(input.status ? { status: input.status } : {}),
          ...(passwordHash ? { passwordHash } : {}),
          ...(signOut ? { tokenVersion: sql`${users.tokenVersion} + 1` } : {}),
        })
        .where(eq(users.id, id));
    });
    await audit(ctx, req, 'team.update', 'admin', id, {
      email: before.email,
      ...(input.name && input.name !== before.name ? { name: input.name } : {}),
      ...(input.permissions
        ? { permissions: { from: before.permissions, to: input.permissions } }
        : {}),
      ...(input.status && input.status !== before.status
        ? { status: { from: before.status, to: input.status } }
        : {}),
      ...(input.password ? { password: 'reset' } : {}),
    });
    res.json(await team(db));
  });

  r.delete('/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const done = await db
      .delete(users)
      .where(and(eq(users.id, id), eq(users.role, 'admin')))
      .returning({ email: users.email });
    if (done.length === 0) throw notFound('We couldn’t find that admin.');
    await audit(ctx, req, 'team.delete', 'admin', id, { email: done[0]?.email });
    res.json(await team(db));
  });
  return r;
}

// ---------- audit log (super admin only) ----------

export function adminAuditRouter(ctx: RouteContext): Router {
  const r = Router();
  r.use(requireAdmin(ctx.env, ctx.db), requireSuperAdmin(), noStore);
  r.get('/', async (req, res) => {
    const q = parse(pagingSchema, req.query);
    const [rows, [total]] = await Promise.all([
      ctx.db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(q.limit)
        .offset((q.page - 1) * q.limit),
      ctx.db.select({ n: count() }).from(auditLogs),
    ]);
    const items: AuditEntry[] = rows.map((a) => ({
      id: a.id,
      actorEmail: a.actorEmail,
      action: a.action,
      entity: a.entity,
      entityId: a.entityId,
      data: a.data ?? null,
      createdAt: a.createdAt.toISOString(),
    }));
    res.json({ items, page: q.page, limit: q.limit, total: total?.n ?? 0 });
  });
  return r;
}
