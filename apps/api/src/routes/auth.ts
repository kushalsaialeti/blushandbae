/**
 * Customer auth (/api/auth): register, login, refresh, logout, me, forgot, reset.
 * Login never reveals whether an email exists.
 */
import { createHash, randomBytes } from 'node:crypto';
import { forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema } from '@bb/shared';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { Router } from 'express';
import { passwordResets, users } from '../db/schema';
import {
  COOKIES,
  clearSession,
  currentCustomer,
  hashPassword,
  issueSession,
  readCookie,
  requireCustomer,
  verifyPassword,
  verifyToken,
} from '../lib/auth';
import { HttpError, conflict, parse, unauthorized } from '../lib/http';
import { limiter } from '../lib/rate-limit';
import type { RouteContext } from './context';

export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  phone: string | null;
}

function publicUser(u: {
  id: string;
  email: string;
  name: string;
  phone: string | null;
}): PublicUser {
  return { id: u.id, email: u.email, name: u.name, phone: u.phone };
}

export function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === '23505';
}

const INVALID_LOGIN = 'That email and password don’t match. Please try again.';

export function authRouter(ctx: RouteContext): Router {
  const { db, env } = ctx;
  const r = Router();
  const authLimit = limiter(ctx.rateLimits.auth);

  async function activeCustomer(id: string) {
    const [u] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return u?.role === 'customer' && u.status === 'active' ? u : null;
  }

  r.post('/register', authLimit, async (req, res) => {
    const input = parse(registerSchema, req.body);
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);
    if (existing) {
      throw conflict('An account with this email already exists. Try signing in.', 'email_taken');
    }
    const passwordHash = await hashPassword(input.password);
    try {
      const [user] = await db
        .insert(users)
        .values({
          email: input.email,
          name: input.name,
          phone: input.phone ?? null,
          passwordHash,
          role: 'customer',
        })
        .returning();
      if (!user) throw new Error('insert returned no row');
      await issueSession(res, env, 'customer', user);
      res.status(201).json({ user: publicUser(user) });
    } catch (err: unknown) {
      if (isUniqueViolation(err)) {
        throw conflict('An account with this email already exists. Try signing in.', 'email_taken');
      }
      throw err;
    }
  });

  r.post('/login', authLimit, async (req, res) => {
    const input = parse(loginSchema, req.body);
    const [u] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
    const eligible = u?.role === 'customer' && u.status === 'active' ? u : null;
    const ok = await verifyPassword(input.password, eligible?.passwordHash ?? null);
    if (!ok || !eligible) throw unauthorized(INVALID_LOGIN, 'invalid_credentials');
    await db.update(users).set({ lastLoginAt: ctx.now() }).where(eq(users.id, eligible.id));
    await issueSession(res, env, 'customer', eligible);
    res.json({ user: publicUser(eligible) });
  });

  r.post('/refresh', async (req, res) => {
    const claims = await verifyToken(
      env,
      'customer',
      'refresh',
      readCookie(req, COOKIES.customer.refresh.name),
    );
    const u = claims ? await activeCustomer(claims.userId) : null;
    if (!claims || u?.tokenVersion !== claims.tokenVersion) {
      clearSession(res, env, 'customer');
      throw unauthorized('Your session has ended. Please sign in again.', 'session_expired');
    }
    await issueSession(res, env, 'customer', u);
    res.json({ user: publicUser(u) });
  });

  r.post('/logout', (_req, res) => {
    clearSession(res, env, 'customer');
    res.json({ ok: true });
  });

  r.get('/me', requireCustomer(env), async (req, res) => {
    const principal = currentCustomer(req);
    const u = principal ? await activeCustomer(principal.id) : null;
    if (!u) throw unauthorized();
    res.json({ user: publicUser(u) });
  });

  r.post('/forgot', authLimit, async (req, res) => {
    const input = parse(forgotPasswordSchema, req.body);
    const [u] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
    if (u?.role === 'customer' && u.status === 'active') {
      const token = randomBytes(32).toString('hex');
      await db.insert(passwordResets).values({
        userId: u.id,
        tokenHash: hashResetToken(token),
        expiresAt: new Date(ctx.now().getTime() + RESET_TOKEN_TTL_MS),
      });
      const resetUrl = `${env.WEB_ORIGIN}/reset-password?token=${token}`;
      await ctx.notifier.passwordReset({ to: u.email, name: u.name, resetUrl });
    }
    // Same answer either way, so the form doesn't reveal which emails have accounts.
    res.json({ ok: true });
  });

  r.post('/reset', authLimit, async (req, res) => {
    const input = parse(resetPasswordSchema, req.body);
    const tokenHash = hashResetToken(input.token);
    const passwordHash = await hashPassword(input.password);
    const done = await db.transaction(async (tx) => {
      // Claim the token atomically so it can only ever be used once.
      const [claimed] = await tx
        .update(passwordResets)
        .set({ usedAt: ctx.now() })
        .where(
          and(
            eq(passwordResets.tokenHash, tokenHash),
            isNull(passwordResets.usedAt),
            gt(passwordResets.expiresAt, ctx.now()),
          ),
        )
        .returning({ userId: passwordResets.userId });
      if (!claimed) return false;
      // New password and a token_version bump: every other session is signed out.
      await tx
        .update(users)
        .set({ passwordHash, tokenVersion: sql`${users.tokenVersion} + 1` })
        .where(eq(users.id, claimed.userId));
      return true;
    });
    if (!done) {
      throw new HttpError(
        400,
        'invalid_token',
        'This reset link has expired or was already used. Please ask for a new one.',
      );
    }
    clearSession(res, env, 'customer');
    res.json({ ok: true });
  });

  return r;
}
