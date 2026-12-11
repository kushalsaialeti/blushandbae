/**
 * Customer auth (/api/auth). Three ways in, each switched on by the owner (admin → settings) and
 * live only when configured (services/auth-methods.ts):
 * - email + password: register, login, forgot, reset. Login never reveals whether an email exists.
 * - Google: /google/start → Google → /google/callback (PKCE, state, nonce; services/google.ts).
 * - phone: /otp/request → code by WhatsApp → /otp/verify → (new number) /otp/complete.
 * Plus refresh, logout, me and /methods (what the sign-in page offers).
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  forgotPasswordSchema,
  googleCallbackQuerySchema,
  googleStartQuerySchema,
  loginSchema,
  otpRequestSchema,
  otpVerifySchema,
  OTP_RESEND_S,
  OTP_TTL_S,
  phoneSignupSchema,
  registerSchema,
  resetPasswordSchema,
  type AuthMethodsResponse,
  type OtpRequestResponse,
  type OtpVerifyResponse,
  type SessionUser,
} from '@bb/shared';
import { and, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import { Router, type CookieOptions, type Response } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import type { Db } from '../db/client';
import { passwordResets, users } from '../db/schema';
import type { Env } from '../env';
import {
  clearSession,
  currentCustomer,
  endSession,
  hashPassword,
  issueSession,
  readCookie,
  refreshSession,
  requireCustomer,
  revokeAllSessions,
  verifyPassword,
} from '../lib/auth';
import { HttpError, conflict, parse, unauthorized } from '../lib/http';
import { limiter } from '../lib/rate-limit';
import { authMethods, requireAuthMethod } from '../services/auth-methods';
import {
  GoogleAuthError,
  pkceChallenge,
  randomToken,
  type GoogleIdentity,
} from '../services/google';
import {
  issueOtp,
  OtpSendError,
  PHONE_PROOF_COOKIE,
  PHONE_PROOF_TTL_S,
  readPhoneProof,
  signPhoneProof,
  verifyOtp,
} from '../services/otp';
import type { RouteContext } from './context';

export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

type UserRow = typeof users.$inferSelect;

export function publicUser(u: UserRow): SessionUser {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    phone: u.phone,
    phoneVerified: u.phoneVerifiedAt !== null,
    hasPassword: u.passwordHash !== null,
  };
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

export function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === '23505';
}

const INVALID_LOGIN = 'That email and password don’t match. Please try again.';
const EMAIL_TAKEN = 'An account with this email already exists. Try signing in.';

// ---------- Google round trip state (a short-lived signed cookie) ----------

const OAUTH_COOKIE = { name: 'bb_oauth', path: '/api/auth/google' } as const;
const OAUTH_TTL_S = 10 * 60;

function oauthKey(env: Env): Uint8Array {
  return new TextEncoder().encode(
    createHmac('sha256', env.JWT_REFRESH_SECRET).update('google-oauth-state').digest('hex'),
  );
}

interface OAuthState {
  state: string;
  nonce: string;
  verifier: string;
  next: string;
}

async function readOAuthState(env: Env, token: string | undefined): Promise<OAuthState | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, oauthKey(env), {
      audience: 'google-oauth',
      algorithms: ['HS256'],
    });
    const { state, nonce, verifier, next } = payload;
    if (
      typeof state !== 'string' ||
      typeof nonce !== 'string' ||
      typeof verifier !== 'string' ||
      typeof next !== 'string'
    ) {
      return null;
    }
    return { state, nonce, verifier, next };
  } catch {
    return null;
  }
}

/** Constant-time string comparison (state values). */
function sameToken(a: string, b: string): boolean {
  const x = createHash('sha256').update(a).digest();
  const y = createHash('sha256').update(b).digest();
  return timingSafeEqual(x, y);
}

function shortCookie(env: Env, path: string, maxAgeS: number): CookieOptions {
  return {
    httpOnly: true,
    // Lax: sent on Google's top-level redirect back to us, never on cross-site subrequests.
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path,
    maxAge: maxAgeS * 1000,
  };
}

/** A display name from Google, or the email's first part. */
function nameFor(identity: GoogleIdentity): string {
  const raw = (identity.name ?? identity.email.split('@')[0] ?? '').trim().slice(0, 80);
  return raw.length >= 2 ? raw : 'shopper';
}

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
  const passwordOn = requireAuthMethod(ctx, 'emailPassword');
  const phoneOn = requireAuthMethod(ctx, 'phoneOtp');

  async function activeCustomer(id: string) {
    const [u] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return u?.role === 'customer' && u.status === 'active' ? u : null;
  }

  async function signInAs(res: Response, u: UserRow): Promise<void> {
    await db.update(users).set({ lastLoginAt: ctx.now() }).where(eq(users.id, u.id));
    await issueSession(res, env, db, 'customer', u);
  }

  /** What the sign-in page offers right now. */
  r.get('/methods', async (_req, res) => {
    const body: AuthMethodsResponse = { methods: (await authMethods(ctx)).live };
    res.set('Cache-Control', 'no-store');
    res.json(body);
  });

  // ---------- email + password ----------

  r.post('/register', authLimit, passwordOn, async (req, res) => {
    const input = parse(registerSchema, req.body);
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);
    if (existing) throw conflict(EMAIL_TAKEN, 'email_taken');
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
      if (isUniqueViolation(err)) throw conflict(EMAIL_TAKEN, 'email_taken');
      throw err;
    }
  });

  r.post('/login', authLimit, passwordOn, loginEmailLimit, async (req, res) => {
    const input = parse(loginSchema, req.body);
    const [u] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
    const eligible = u?.role === 'customer' && u.status === 'active' ? u : null;
    // No password (a Google or phone account) compares against the dummy hash: same timing.
    const ok = await verifyPassword(input.password, eligible?.passwordHash ?? null);
    if (!ok || !eligible) throw unauthorized(INVALID_LOGIN, 'invalid_credentials');
    await signInAs(res, eligible);
    res.json({ user: publicUser(eligible) });
  });

  r.post('/forgot', authLimit, passwordOn, forgotEmailLimit, async (req, res) => {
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

  /** A link already sent keeps working even if the owner switches passwords off meanwhile. */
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
      // New password and a token_version bump: every other session is signed out. The link
      // reached the inbox, so the email is proven.
      await tx
        .update(users)
        .set({
          passwordHash,
          tokenVersion: sql`${users.tokenVersion} + 1`,
          emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())`,
        })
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

  // ---------- sessions ----------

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
    res.set('Cache-Control', 'private, no-store');
    res.json({ user: publicUser(u) });
  });

  // ---------- Google ----------

  const toLogin = (code: string, next?: string) =>
    `${env.WEB_ORIGIN}/login?error=${code}${next ? `&next=${encodeURIComponent(next)}` : ''}`;

  r.get('/google/start', authLimit, async (req, res) => {
    const { next } = parse(googleStartQuerySchema, req.query);
    const { live } = await authMethods(ctx);
    if (!live.google || !ctx.google) {
      res.redirect(303, toLogin('google_unavailable', next));
      return;
    }
    const st: OAuthState = {
      state: randomToken(),
      nonce: randomToken(),
      verifier: randomToken(48),
      next,
    };
    const cookie = await new SignJWT({ ...st })
      .setProtectedHeader({ alg: 'HS256' })
      .setAudience('google-oauth')
      .setIssuedAt()
      .setExpirationTime(`${OAUTH_TTL_S}s`)
      .sign(oauthKey(env));
    res.cookie(OAUTH_COOKIE.name, cookie, shortCookie(env, OAUTH_COOKIE.path, OAUTH_TTL_S));
    res.set('Cache-Control', 'no-store');
    res.redirect(
      303,
      ctx.google.authorizationUrl({
        state: st.state,
        nonce: st.nonce,
        codeChallenge: pkceChallenge(st.verifier),
      }),
    );
  });

  /** Links a verified Google identity to its account, or makes one. Returns an error code. */
  async function accountForGoogle(identity: GoogleIdentity): Promise<UserRow | string> {
    if (!identity.emailVerified) return 'google_unverified';
    const usable = (u: UserRow) => u.role === 'customer' && u.status === 'active';

    const [bySub] = await db.select().from(users).where(eq(users.googleSub, identity.sub)).limit(1);
    if (bySub) return usable(bySub) ? bySub : 'account_unavailable';

    const [byEmail] = await db.select().from(users).where(eq(users.email, identity.email)).limit(1);
    if (byEmail) {
      if (!usable(byEmail) || byEmail.googleSub !== null) return 'account_unavailable';
      // Google proves the inbox. If the account's email was never proven, whoever chose its
      // password may not own the inbox (an account made in advance with someone else's email):
      // that password and its sessions stop working, and the account is now Google's.
      const unproven = byEmail.emailVerifiedAt === null && byEmail.passwordHash !== null;
      const [linked] = await db.transaction(async (tx) => {
        if (unproven) await retireResetLinks(tx, byEmail.id, ctx.now());
        return tx
          .update(users)
          .set({
            googleSub: identity.sub,
            emailVerifiedAt: byEmail.emailVerifiedAt ?? ctx.now(),
            ...(unproven
              ? { passwordHash: null, tokenVersion: sql`${users.tokenVersion} + 1` }
              : {}),
          })
          .where(and(eq(users.id, byEmail.id), isNull(users.googleSub)))
          .returning();
      });
      if (!linked) return 'google_failed';
      if (unproven) await revokeAllSessions(db, linked.id, 'customer');
      return linked;
    }

    try {
      const [created] = await db
        .insert(users)
        .values({
          email: identity.email,
          name: nameFor(identity),
          googleSub: identity.sub,
          emailVerifiedAt: ctx.now(),
          passwordHash: null,
          role: 'customer',
        })
        .returning();
      return created ?? 'google_failed';
    } catch (err: unknown) {
      // Two callbacks at once: the other one made it.
      if (isUniqueViolation(err)) {
        const [again] = await db
          .select()
          .from(users)
          .where(eq(users.googleSub, identity.sub))
          .limit(1);
        return again && usable(again) ? again : 'google_failed';
      }
      throw err;
    }
  }

  r.get('/google/callback', authLimit, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const saved = await readOAuthState(env, readCookie(req, OAUTH_COOKIE.name));
    // The state cookie is single-use.
    res.clearCookie(OAUTH_COOKIE.name, {
      ...shortCookie(env, OAUTH_COOKIE.path, 0),
      maxAge: undefined,
    });
    const q = googleCallbackQuerySchema.safeParse(req.query);
    const next = saved?.next ?? '/account';
    if (!q.success || !saved || !q.data.state || !sameToken(q.data.state, saved.state)) {
      ctx.logger.warn('google callback with a missing or wrong state');
      res.redirect(303, toLogin('google_failed'));
      return;
    }
    if (q.data.error || !q.data.code) {
      res.redirect(
        303,
        toLogin(q.data.error === 'access_denied' ? 'google_cancelled' : 'google_failed', next),
      );
      return;
    }
    const { live } = await authMethods(ctx);
    if (!live.google || !ctx.google) {
      res.redirect(303, toLogin('google_unavailable', next));
      return;
    }
    let identity: GoogleIdentity;
    try {
      identity = await ctx.google.exchange({
        code: q.data.code,
        codeVerifier: saved.verifier,
        nonce: saved.nonce,
      });
    } catch (err: unknown) {
      if (!(err instanceof GoogleAuthError)) throw err;
      ctx.logger.warn({ reason: err.message }, 'google sign-in failed');
      res.redirect(303, toLogin('google_failed', next));
      return;
    }
    const account = await accountForGoogle(identity);
    if (typeof account === 'string') {
      res.redirect(303, toLogin(account, next));
      return;
    }
    await signInAs(res, account);
    res.redirect(303, `${env.WEB_ORIGIN}${next}`);
  });

  // ---------- phone + one-time code ----------

  r.post('/otp/request', authLimit, phoneOn, async (req, res) => {
    const { phone } = parse(otpRequestSchema, req.body);
    const code = await issueOtp(db, env, { phone, purpose: 'login', userId: null, now: ctx.now() });
    try {
      await ctx.otp.send(phone, code);
    } catch (err: unknown) {
      if (!(err instanceof OtpSendError)) throw err;
      ctx.logger.error({ reason: err.message }, 'sign-in code not sent');
      throw new HttpError(
        502,
        'otp_send_failed',
        'We couldn’t send your code just now. Please try again in a moment.',
      );
    }
    const body: OtpRequestResponse = { ok: true, expiresIn: OTP_TTL_S, resendIn: OTP_RESEND_S };
    res.json(body);
  });

  r.post('/otp/verify', authLimit, phoneOn, async (req, res) => {
    const { phone, code } = parse(otpVerifySchema, req.body);
    const ok = await verifyOtp(db, env, {
      phone,
      purpose: 'login',
      userId: null,
      code,
      now: ctx.now(),
    });
    if (!ok) {
      throw new HttpError(400, 'invalid_code', 'That code isn’t right or has expired.', {
        code: ['That code isn’t right or has expired.'],
      });
    }
    const [owner] = await db
      .select()
      .from(users)
      .where(and(eq(users.phone, phone), isNotNull(users.phoneVerifiedAt)))
      .limit(1);
    if (owner) {
      if (owner.role !== 'customer' || owner.status !== 'active') {
        throw new HttpError(
          403,
          'account_unavailable',
          'This number can’t be used to sign in. Please contact us if you need help.',
        );
      }
      await signInAs(res, owner);
      const body: OtpVerifyResponse = { status: 'signed_in', user: publicUser(owner) };
      res.json(body);
      return;
    }
    // A new number: remember it was proven, then ask for a name and email.
    res.cookie(
      PHONE_PROOF_COOKIE.name,
      await signPhoneProof(env, phone),
      shortCookie(env, PHONE_PROOF_COOKIE.path, PHONE_PROOF_TTL_S),
    );
    const body: OtpVerifyResponse = { status: 'needs_details' };
    res.json(body);
  });

  r.post('/otp/complete', authLimit, phoneOn, async (req, res) => {
    const phone = await readPhoneProof(env, readCookie(req, PHONE_PROOF_COOKIE.name));
    if (!phone) {
      throw new HttpError(
        401,
        'phone_unverified',
        'Your code has timed out. Please ask for a new one.',
      );
    }
    const input = parse(phoneSignupSchema, req.body);
    const [taken] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);
    if (taken) {
      throw conflict(
        'An account already uses this email. Sign in with it, then add this number in your account.',
        'email_taken',
      );
    }
    let user: UserRow | undefined;
    try {
      [user] = await db
        .insert(users)
        .values({
          email: input.email,
          name: input.name,
          phone,
          phoneVerifiedAt: ctx.now(),
          passwordHash: null,
          role: 'customer',
        })
        .returning();
    } catch (err: unknown) {
      if (isUniqueViolation(err)) {
        throw conflict('This email or number already has an account. Try signing in.', 'taken');
      }
      throw err;
    }
    if (!user) throw new Error('insert returned no row');
    res.clearCookie(PHONE_PROOF_COOKIE.name, {
      ...shortCookie(env, PHONE_PROOF_COOKIE.path, 0),
      maxAge: undefined,
    });
    await signInAs(res, user);
    res.status(201).json({ user: publicUser(user) });
  });

  return r;
}
