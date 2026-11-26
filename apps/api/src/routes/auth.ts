/**
 * Customer auth (/api/auth): register, login, refresh, logout, me, forgot, reset.
 * Login never reveals whether an email exists.
 */
import { createHash, randomBytes } from 'node:crypto';
import { forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema } from '@bb/shared';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { Router } from 'express';
import type { Db } from '../db/client';
import { passwordResets, users } from '../db/schema';
import {
  clearSession,
  currentCustomer,
  endSession,
  hashPassword,
  issueSession,
  refreshSession,
  requireCustomer,
  revokeAllSessions,
  verifyPassword,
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

/** Marks every unused reset link of a user as used. */
export async function retireResetLinks(db: Db, userId: string, now: Date): Promise<void> {
  await db
    .update(passwordResets)
    .set({ usedAt: now })
    .where(and(eq(passwordResets.userId, userId), isNull(passwordResets.usedAt)));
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
  const shared = (name: string) => ({ db, name });
  const authLimit = limiter(ctx.rateLimits.auth, { store: shared('auth') });
  // Per email, wrong passwords only: holds against guessing spread over many IPs.
  const loginEmailLimit = limiter(ctx.rateLimits.loginEmail, {
    store: shared('login-email'),
    by: 'email',
    failuresOnly: true,
  });
  const forgotEmailLimit = limiter(ctx.rateLimits.forgotEmail, {
    store: shared('forgot-email'),
    by: 'email',
  });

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
      await issueSession(res, env, db, 'customer', user);
      res.status(201).json({ user: publicUser(user) });
    } catch (err: unknown) {
      if (isUniqueViolation(err)) {
        throw conflict('An account with this email already exists. Try signing in.', 'email_taken');
      }
      throw err;
    }
  });

  r.post('/login', authLimit, loginEmailLimit, async (req, res) => {
    const input = parse(loginSchema, req.body);
    const [u] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
    const eligible = u?.role === 'customer' && u.status === 'active' ? u : null;
    const ok = await verifyPassword(input.password, eligible?.passwordHash ?? null);
    if (!ok || !eligible) throw unauthorized(INVALID_LOGIN, 'invalid_credentials');
    await db.update(users).set({ lastLoginAt: ctx.now() }).where(eq(users.id, eligible.id));
    await issueSession(res, env, db, 'customer', eligible);
    res.json({ user: publicUser(eligible) });
  });

  r.post('/refresh', async (req, res) => {
    const outcome = await refreshSession(req, res, env, db, 'customer', activeCustomer);
    if (!outcome.ok) {
      if (outcome.reason === 'reused') ctx.logger.warn('customer refresh token reused');
      clearSession(res, env, 'customer');
      throw unauthorized('Your session has ended. Please sign in again.', 'session_expired');
    }
    res.json({ user: publicUser(outcome.user) });
  });

  r.post('/logout', async (req, res) => {
    await endSession(req, res, env, db, 'customer');
    res.json({ ok: true });
  });

  r.get('/me', requireCustomer(env, db), async (req, res) => {
    const principal = currentCustomer(req);
    const u = principal ? await activeCustomer(principal.id) : null;
    if (!u) throw unauthorized();
    res.json({ user: publicUser(u) });
  });

  r.post('/forgot', authLimit, forgotEmailLimit, async (req, res) => {
    const input = parse(forgotPasswordSchema, req.body);
    const [u] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
    if (u?.role === 'customer' && u.status === 'active') {
      const token = randomBytes(32).toString('hex');
      await db.transaction(async (tx) => {
        // Only the newest link works: earlier ones are retired.
        await retireResetLinks(tx, u.id, ctx.now());
        await tx.insert(passwordResets).values({
          userId: u.id,
          tokenHash: hashResetToken(token),
          expiresAt: new Date(ctx.now().getTime() + RESET_TOKEN_TTL_MS),
        });
      });
      const resetUrl = `${env.WEB_ORIGIN}/reset-password?token=${token}`;
      // Not awaited: waiting for the mail provider would make known emails answer slower.
      ctx.notifier.passwordReset({ to: u.email, name: u.name, resetUrl }).catch((err: unknown) => {
        ctx.logger.error({ err }, 'password reset email failed');
      });
    }
    // Same answer either way, so the form doesn't reveal which emails have accounts.
    res.json({ ok: true });
  });

  r.post('/reset', authLimit, async (req, res) => {
    const input = parse(resetPasswordSchema, req.body);
    const tokenHash = hashResetToken(input.token);
    const passwordHash = await hashPassword(input.password);
    const userId = await db.transaction(async (tx) => {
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
      if (!claimed) return null;
      // Any other link for this account stops working too.
      await retireResetLinks(tx, claimed.userId, ctx.now());
      // New password and a token_version bump: every other session is signed out.
      await tx
        .update(users)
        .set({ passwordHash, tokenVersion: sql`${users.tokenVersion} + 1` })
        .where(eq(users.id, claimed.userId));
      return claimed.userId;
    });
    if (!userId) {
      throw new HttpError(
        400,
        'invalid_token',
        'This reset link has expired or was already used. Please ask for a new one.',
      );
    }
    await revokeAllSessions(db, userId, 'customer');
    clearSession(res, env, 'customer');
    res.json({ ok: true });
  });

  return r;
}
