/**
 * End-to-end test hooks (/api/test-hooks). Mounted only when E2E_TEST_HOOKS=true, which env
 * validation refuses in production. They set up states the storefront can't reach on its own
 * (an admin changing COD settings, a delivered or returned order) until the admin panel exists.
 */
import {
  DEFAULT_CHECKOUT_SETTINGS,
  ORDER_STATUSES,
  checkoutSettingsSchema,
  emailSchema,
  orderNumberSchema,
} from '@bb/shared';
import { eq } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { seedProducts } from '../db/seed-data';
import { orders, settings, siteContent, siteContentVersions, users, variants } from '../db/schema';
import { hashPassword } from '../lib/auth';
import { notFound, parse } from '../lib/http';
import { cancelPending, findOrderByNumber } from '../services/orders';
import { outbox } from '../services/notify';
import { hmacHex, mockSecrets } from '../services/payments';
import type { RouteContext } from './context';

/** Known to the Playwright helpers; exists only in the e2e database. */
const E2E_ADMIN = { email: 'team@e2e.test', password: 'e2e-team-password-123' };
const E2E_OWNER = { email: 'owner@e2e.test', password: 'e2e-owner-password-123' };

export function testHooksRouter(ctx: RouteContext): Router {
  const r = Router();

  async function saveSettings(value: unknown) {
    const checkout = parse(checkoutSettingsSchema, value);
    await ctx.db
      .insert(settings)
      .values({ id: 1, checkout })
      .onConflictDoUpdate({ target: settings.id, set: { checkout, updatedAt: new Date() } });
    ctx.settings.clearCache();
    return checkout;
  }

  /**
   * Start of every e2e run: default settings, demo stock back to its seed values, no COD blocks.
   * (The e2e database is kept between runs, so earlier runs' orders would otherwise drain stock.)
   */
  const resetContent = async () => {
    await ctx.db.delete(siteContent);
    await ctx.db.delete(siteContentVersions);
    ctx.content.clearCache();
  };

  r.post('/reset', async (_req, res) => {
    await saveSettings(DEFAULT_CHECKOUT_SETTINGS);
    await resetContent();
    for (const p of seedProducts) {
      for (const v of p.variants) {
        await ctx.db.update(variants).set({ stock: v.stock }).where(eq(variants.sku, v.sku));
      }
    }
    await ctx.db.update(users).set({ codBlocked: false });
    // A known owner login for the admin e2e (the one super admin, created or taken over).
    const ownerHash = await hashPassword(E2E_OWNER.password);
    const [owner] = await ctx.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'super_admin'))
      .limit(1);
    if (owner) {
      await ctx.db
        .update(users)
        .set({ email: E2E_OWNER.email, passwordHash: ownerHash, status: 'active' })
        .where(eq(users.id, owner.id));
    } else {
      await ctx.db.insert(users).values({
        email: E2E_OWNER.email,
        name: 'owner',
        passwordHash: ownerHash,
        role: 'super_admin',
      });
    }
    // A team member with the products permission, for moderating reviews in e2e.
    const passwordHash = await hashPassword(E2E_ADMIN.password);
    await ctx.db
      .insert(users)
      .values({
        email: E2E_ADMIN.email,
        name: 'e2e team',
        passwordHash,
        role: 'admin',
        permissions: ['products'],
      })
      .onConflictDoUpdate({
        target: users.email,
        set: { passwordHash, role: 'admin', status: 'active', permissions: ['products'] },
      });
    res.json({ ok: true });
  });

  /** Merges a partial change into the checkout settings. */
  r.post('/settings', async (req, res) => {
    const current = await ctx.settings.getCheckout();
    const patch = z.record(z.string(), z.unknown()).parse(req.body);
    res.json({ settings: await saveSettings({ ...current, ...patch }) });
  });

  /** Website content back to the launch defaults. */
  r.post('/content/reset', async (_req, res) => {
    await resetContent();
    res.json({ ok: true });
  });

  r.post('/settings/reset', async (_req, res) => {
    res.json({ settings: await saveSettings(DEFAULT_CHECKOUT_SETTINGS) });
  });

  /** Forces an order's status (e.g. delivered or rto history for the COD rules). */
  r.post('/orders/:number/status', async (req, res) => {
    const number = parse(orderNumberSchema, req.params.number);
    const { status } = parse(z.object({ status: z.enum(ORDER_STATUSES) }), req.body);
    const done = await ctx.db
      .update(orders)
      .set({ status })
      .where(eq(orders.number, number))
      .returning({ id: orders.id });
    if (done.length === 0) throw notFound();
    res.json({ ok: true });
  });

  /** Runs the expiry sweep for one unpaid order as if its payment window had passed. */
  r.post('/orders/:number/expire', async (req, res) => {
    const number = parse(orderNumberSchema, req.params.number);
    const order = await findOrderByNumber(ctx.db, number);
    if (!order) throw notFound();
    res.json({ expired: await cancelPending(ctx.db, order.id, 'expired') });
  });

  r.post('/customers/cod-block', async (req, res) => {
    const { email, blocked } = parse(
      z.object({ email: emailSchema, blocked: z.boolean() }),
      req.body,
    );
    await ctx.db.update(users).set({ codBlocked: blocked }).where(eq(users.email, email));
    res.json({ ok: true });
  });

  /** Emails "sent" to one address (console provider with test hooks on), newest first. */
  r.get('/outbox', (req, res) => {
    const { to } = parse(z.object({ to: emailSchema }), req.query);
    res.json({ emails: outbox.filter((e) => e.to === to).reverse() });
  });

  /** Signs a webhook body with the mock provider's webhook secret. */
  r.post('/webhook-signature', (req, res) => {
    if (ctx.payments.name !== 'mock') throw notFound();
    const { body } = parse(z.object({ body: z.string().max(100_000) }), req.body);
    res.json({ signature: hmacHex(mockSecrets(ctx.env).webhookSecret, body) });
  });

  return r;
}
