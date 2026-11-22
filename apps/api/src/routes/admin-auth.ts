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
  COOKIES,
  clearSession,
  currentAdmin,
  issueSession,
  readCookie,
  requireAdmin,
  verifyPassword,
  verifyToken,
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
  const authLimit = limiter(ctx.rateLimits.auth);

  r.post('/login', authLimit, async (req, res) => {
    const input = parse(loginSchema, req.body);
    const [u] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
    const eligible = u && isStaff(u.role) && u.status === 'active' ? u : null;
    const ok = await verifyPassword(input.password, eligible?.passwordHash ?? null);
    if (!ok || !eligible) throw unauthorized(INVALID_LOGIN, 'invalid_credentials');
    await db.update(users).set({ lastLoginAt: ctx.now() }).where(eq(users.id, eligible.id));
    await issueSession(res, env, 'admin', eligible);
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
    const claims = await verifyToken(
      env,
      'admin',
      'refresh',
      readCookie(req, COOKIES.admin.refresh.name),
    );
    const [u] = claims
      ? await db.select().from(users).where(eq(users.id, claims.userId)).limit(1)
      : [];
    if (
      !claims ||
      !u ||
      !isStaff(u.role) ||
      u.status !== 'active' ||
      u.tokenVersion !== claims.tokenVersion
    ) {
      clearSession(res, env, 'admin');
      throw unauthorized('Your admin session has ended. Please sign in again.', 'session_expired');
    }
    await issueSession(res, env, 'admin', u);
    res.json({ admin: publicAdmin(u) });
  });

  r.post('/logout', (_req, res) => {
    clearSession(res, env, 'admin');
    res.json({ ok: true });
  });

  /** Signs this admin out on every device by bumping token_version. */
  r.post('/logout-all', requireAdmin(env, db), async (req, res) => {
    const admin = currentAdmin(req);
    await db
      .update(users)
      .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
      .where(eq(users.id, admin.id));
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
