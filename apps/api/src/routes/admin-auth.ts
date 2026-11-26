/**
 * Admin auth (/api/admin/auth): separate cookies (bb_admin_at / bb_admin_rt, 12 h) and
 * secrets from customers. Every sign-in is audited.
 */
import { PERMISSIONS, isStaff, loginSchema, type Permission, type Role } from '@bb/shared';
import { eq, sql } from 'drizzle-orm';
import { Router } from 'express';
import { users } from '../db/schema';
import { writeAudit } from '../lib/audit';
import {
  clearSession,
  currentAdmin,
  endSession,
  issueSession,
  refreshSession,
  requireAdmin,
  revokeAllSessions,
  verifyPassword,
} from '../lib/auth';
import { parse, unauthorized } from '../lib/http';
import { limiter } from '../lib/rate-limit';
import type { RouteContext } from './context';

export interface PublicAdmin {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Effective permissions (the super admin has all of them). */
  permissions: Permission[];
}

function publicAdmin(a: {
  id: string;
  email: string;
  name: string;
  role: Role;
  permissions: Permission[];
}): PublicAdmin {
  return {
    id: a.id,
    email: a.email,
    name: a.name,
    role: a.role,
    permissions: a.role === 'super_admin' ? [...PERMISSIONS] : a.permissions,
  };
}

const INVALID_LOGIN = 'That email and password don’t match.';

export function adminAuthRouter(ctx: RouteContext): Router {
  const { db, env } = ctx;
  const r = Router();
  const authLimit = limiter(ctx.rateLimits.auth, { store: { db, name: 'admin-auth' } });
  // Per email, wrong passwords only: an admin account can't be guessed from many IPs.
  const emailLimit = limiter(ctx.rateLimits.adminLoginEmail, {
    store: { db, name: 'admin-login-email' },
    by: 'email',
    failuresOnly: true,
  });

  r.post('/login', authLimit, emailLimit, async (req, res) => {
    const input = parse(loginSchema, req.body);
    const [u] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
    const eligible = u && isStaff(u.role) && u.status === 'active' ? u : null;
    const ok = await verifyPassword(input.password, eligible?.passwordHash ?? null);
    if (!ok || !eligible) throw unauthorized(INVALID_LOGIN, 'invalid_credentials');
    await db.update(users).set({ lastLoginAt: ctx.now() }).where(eq(users.id, eligible.id));
    await issueSession(res, env, db, 'admin', eligible);
    await writeAudit(db, {
      actor: eligible,
      action: 'admin.sign_in',
      entity: 'user',
      entityId: eligible.id,
      ip: req.ip ?? null,
    });
    res.json({ admin: publicAdmin(eligible) });
  });

  r.post('/refresh', async (req, res) => {
    const outcome = await refreshSession(req, res, env, db, 'admin', async (id) => {
      const [u] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      return u && isStaff(u.role) && u.status === 'active' ? u : null;
    });
    if (!outcome.ok) {
      if (outcome.reason === 'reused') ctx.logger.warn('admin refresh token reused');
      clearSession(res, env, 'admin');
      throw unauthorized('Your admin session has ended. Please sign in again.', 'session_expired');
    }
    res.json({ admin: publicAdmin(outcome.user) });
  });

  r.post('/logout', async (req, res) => {
    await endSession(req, res, env, db, 'admin');
    res.json({ ok: true });
  });

  /** Signs this admin out on every device by bumping token_version. */
  r.post('/logout-all', requireAdmin(env, db), async (req, res) => {
    const admin = currentAdmin(req);
    await db
      .update(users)
      .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
      .where(eq(users.id, admin.id));
    await revokeAllSessions(db, admin.id, 'admin');
    await writeAudit(db, {
      actor: admin,
      action: 'admin.sign_out_everywhere',
      entity: 'user',
      entityId: admin.id,
      ip: req.ip ?? null,
    });
    clearSession(res, env, 'admin');
    res.json({ ok: true });
  });

  r.get('/me', requireAdmin(env, db), (req, res) => {
    res.json({ admin: publicAdmin(currentAdmin(req)) });
  });

  return r;
}
