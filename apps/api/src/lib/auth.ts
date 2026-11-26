/**
 * Authentication: bcrypt passwords, JWT access + refresh tokens in httpOnly cookies, server-side
 * sessions, and the request guards. Customers and admins use separate secrets, cookie names and
 * paths.
 *
 * Sessions: every sign-in creates a `sessions` row. Tokens carry its id, so signing out revokes
 * the device on the server, and a refresh token that was already rotated (a stolen copy) revokes
 * the whole session. token_version still signs a user out everywhere at once.
 */
import { createHash, randomBytes } from 'node:crypto';
import { hasPermission, isStaff, type Permission, type Role, type UserStatus } from '@bb/shared';
import bcrypt from 'bcryptjs';
import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';
import { and, eq, gt, isNull, lt, or } from 'drizzle-orm';
import type { Db } from '../db/client';
import { sessions, users } from '../db/schema';
import type { Env } from '../env';
import { forbidden, unauthorized } from './http';

// ---------- passwords ----------

export const BCRYPT_COST = 11;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

let dummyHash: Promise<string> | null = null;

/**
 * Compares a password with a stored hash. With no user (unknown email) it still runs a bcrypt
 * compare against a dummy hash, so response time does not reveal whether the email exists.
 */
export async function verifyPassword(password: string, hash: string | null): Promise<boolean> {
  if (hash === null) {
    dummyHash ??= bcrypt.hash(randomBytes(16).toString('hex'), BCRYPT_COST);
    await bcrypt.compare(password, await dummyHash);
    return false;
  }
  return bcrypt.compare(password, hash);
}

// ---------- tokens ----------

export type Audience = 'customer' | 'admin';
type TokenType = 'access' | 'refresh';

export const ACCESS_TTL_S = 15 * 60;
export const CUSTOMER_REFRESH_TTL_S = 30 * 24 * 60 * 60;
export const ADMIN_REFRESH_TTL_S = 12 * 60 * 60;
/**
 * However active, an admin signs in again a week after signing in (the 12 h refresh window slides
 * with use; this doesn't). Customers: 30 days without a visit ends the session.
 */
export const ADMIN_MAX_SESSION_MS = 7 * 24 * 60 * 60 * 1000;
/** Two tabs refreshing at once: the older refresh token still works this long after rotation. */
export const REFRESH_GRACE_MS = 60 * 1000;

const ISSUER = 'bb-api';

function secretFor(env: Env, audience: Audience, type: TokenType): Uint8Array {
  const value =
    audience === 'customer'
      ? type === 'access'
        ? env.JWT_ACCESS_SECRET
        : env.JWT_REFRESH_SECRET
      : type === 'access'
        ? env.ADMIN_JWT_ACCESS_SECRET
        : env.ADMIN_JWT_REFRESH_SECRET;
  return new TextEncoder().encode(value);
}

export interface TokenClaims {
  userId: string;
  tokenVersion: number;
  /** The sessions row this token belongs to. */
  sessionId: string;
  /** Refresh tokens only: this token's id (the session stores its sha256). */
  jti?: string | undefined;
}

export async function signToken(
  env: Env,
  audience: Audience,
  type: TokenType,
  claims: TokenClaims,
  ttlSeconds: number,
): Promise<string> {
  return new SignJWT({
    tv: claims.tokenVersion,
    typ: type,
    sid: claims.sessionId,
    ...(claims.jti ? { jti: claims.jti } : {}),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.userId)
    .setIssuer(ISSUER)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(secretFor(env, audience, type));
}

/** Returns the claims, or null for a missing / expired / tampered / wrong-type token. */
export async function verifyToken(
  env: Env,
  audience: Audience,
  type: TokenType,
  token: string | undefined,
): Promise<TokenClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretFor(env, audience, type), {
      issuer: ISSUER,
      audience,
      algorithms: ['HS256'],
    });
    if (
      payload.typ !== type ||
      typeof payload.sub !== 'string' ||
      typeof payload.tv !== 'number' ||
      typeof payload.sid !== 'string' ||
      (type === 'refresh' && typeof payload.jti !== 'string')
    ) {
      return null;
    }
    return {
      userId: payload.sub,
      tokenVersion: payload.tv,
      sessionId: payload.sid,
      jti: typeof payload.jti === 'string' ? payload.jti : undefined,
    };
  } catch (err: unknown) {
    if (err instanceof joseErrors.JOSEError) return null;
    throw err;
  }
}

// ---------- cookies ----------

export const COOKIES = {
  customer: {
    access: { name: 'bb_at', path: '/' },
    refresh: { name: 'bb_rt', path: '/api/auth' },
    refreshTtl: CUSTOMER_REFRESH_TTL_S,
  },
  admin: {
    access: { name: 'bb_admin_at', path: '/api/admin' },
    refresh: { name: 'bb_admin_rt', path: '/api/admin/auth' },
    refreshTtl: ADMIN_REFRESH_TTL_S,
  },
} as const;

function cookieOptions(env: Env, path: string, maxAgeSeconds: number): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path,
    maxAge: maxAgeSeconds * 1000,
  };
}

export function clearSession(res: Response, env: Env, audience: Audience): void {
  const c = COOKIES[audience];
  const base = { httpOnly: true, sameSite: 'lax', secure: env.NODE_ENV === 'production' } as const;
  res.clearCookie(c.access.name, { ...base, path: c.access.path });
  res.clearCookie(c.refresh.name, { ...base, path: c.refresh.path });
}

export function readCookie(req: Request, name: string): string | undefined {
  const cookies: unknown = req.cookies;
  if (typeof cookies !== 'object' || cookies === null) return undefined;
  const value: unknown = (cookies as Record<string, unknown>)[name];
  return typeof value === 'string' ? value : undefined;
}

// ---------- sessions ----------

const hashJti = (jti: string) => createHash('sha256').update(jti).digest('hex');
const newJti = () => randomBytes(24).toString('base64url');
/** The refresh window from `from`, never past an admin session's hard limit. */
function refreshExpiry(audience: Audience, from: Date, createdAt: Date = from): Date {
  const sliding = from.getTime() + COOKIES[audience].refreshTtl * 1000;
  return new Date(
    audience === 'admin' ? Math.min(sliding, createdAt.getTime() + ADMIN_MAX_SESSION_MS) : sliding,
  );
}

/** Sets the access cookie, and the refresh cookie when a new refresh token id is given. */
async function setSessionCookies(
  res: Response,
  env: Env,
  audience: Audience,
  claims: Omit<TokenClaims, 'jti'>,
  jti: string | null,
): Promise<void> {
  const c = COOKIES[audience];
  const access = await signToken(env, audience, 'access', claims, ACCESS_TTL_S);
  res.cookie(c.access.name, access, cookieOptions(env, c.access.path, ACCESS_TTL_S));
  if (jti) {
    const refresh = await signToken(env, audience, 'refresh', { ...claims, jti }, c.refreshTtl);
    res.cookie(c.refresh.name, refresh, cookieOptions(env, c.refresh.path, c.refreshTtl));
  }
}

/** Signs the user in on this device: a new sessions row plus access and refresh cookies. */
export async function issueSession(
  res: Response,
  env: Env,
  db: Db,
  audience: Audience,
  user: { id: string; tokenVersion: number },
): Promise<void> {
  const jti = newJti();
  const [row] = await db
    .insert(sessions)
    .values({
      userId: user.id,
      audience,
      refreshJti: hashJti(jti),
      expiresAt: refreshExpiry(audience, new Date()),
    })
    .returning({ id: sessions.id });
  if (!row) throw new Error('session insert returned no row');
  await setSessionCookies(
    res,
    env,
    audience,
    { userId: user.id, tokenVersion: user.tokenVersion, sessionId: row.id },
    jti,
  );
}

async function revokeSessionById(db: Db, id: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.id, id), isNull(sessions.revokedAt)));
}

export type RefreshOutcome<U> = { ok: true; user: U } | { ok: false; reason: 'invalid' | 'reused' };

/**
 * Refresh: checks the refresh cookie, its session and the user (`loadUser` returns null for
 * anyone no longer allowed in), then rotates the refresh token. A refresh token that was already
 * rotated, presented outside the short grace window, means a copy is in someone else's hands: the
 * session is revoked.
 */
export async function refreshSession<U extends { id: string; tokenVersion: number }>(
  req: Request,
  res: Response,
  env: Env,
  db: Db,
  audience: Audience,
  loadUser: (id: string) => Promise<U | null>,
): Promise<RefreshOutcome<U>> {
  const claims = await verifyToken(
    env,
    audience,
    'refresh',
    readCookie(req, COOKIES[audience].refresh.name),
  );
  if (!claims?.jti) return { ok: false, reason: 'invalid' };
  const now = new Date();
  const [session] = await db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.id, claims.sessionId),
        eq(sessions.userId, claims.userId),
        eq(sessions.audience, audience),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, now),
      ),
    )
    .limit(1);
  if (!session) return { ok: false, reason: 'invalid' };
  if (audience === 'admin' && now.getTime() - session.createdAt.getTime() >= ADMIN_MAX_SESSION_MS) {
    await revokeSessionById(db, session.id);
    return { ok: false, reason: 'invalid' };
  }
  const user = await loadUser(claims.userId);
  if (user?.tokenVersion !== claims.tokenVersion) {
    await revokeSessionById(db, session.id);
    return { ok: false, reason: 'invalid' };
  }
  const base = { userId: user.id, tokenVersion: user.tokenVersion, sessionId: session.id };
  const presented = hashJti(claims.jti);

  if (presented === session.refreshJti) {
    const next = newJti();
    const rotated = await db
      .update(sessions)
      .set({
        refreshJti: hashJti(next),
        previousJti: presented,
        rotatedAt: now,
        expiresAt: refreshExpiry(audience, now, session.createdAt),
      })
      // Only if nobody rotated it in the meantime.
      .where(and(eq(sessions.id, session.id), eq(sessions.refreshJti, presented)))
      .returning({ id: sessions.id });
    // Lost the race to another tab: that tab's answer carries the new refresh cookie.
    await setSessionCookies(res, env, audience, base, rotated.length ? next : null);
    return { ok: true, user };
  }
  const withinGrace =
    presented === session.previousJti &&
    session.rotatedAt !== null &&
    now.getTime() - session.rotatedAt.getTime() < REFRESH_GRACE_MS;
  if (withinGrace) {
    await setSessionCookies(res, env, audience, base, null);
    return { ok: true, user };
  }
  await revokeSessionById(db, session.id);
  return { ok: false, reason: 'reused' };
}

/** Signs this device out: revokes its session (named by either cookie) and clears the cookies. */
export async function endSession(
  req: Request,
  res: Response,
  env: Env,
  db: Db,
  audience: Audience,
): Promise<void> {
  const c = COOKIES[audience];
  const claims =
    (await verifyToken(env, audience, 'refresh', readCookie(req, c.refresh.name))) ??
    (await verifyToken(env, audience, 'access', readCookie(req, c.access.name)));
  if (claims) {
    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(sessions.id, claims.sessionId),
          eq(sessions.userId, claims.userId),
          isNull(sessions.revokedAt),
        ),
      );
  }
  clearSession(res, env, audience);
}

/** Revokes every session of a user for one audience (password change, "sign out everywhere"). */
export async function revokeAllSessions(db: Db, userId: string, audience: Audience): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(
      and(eq(sessions.userId, userId), eq(sessions.audience, audience), isNull(sessions.revokedAt)),
    );
}

/** Deletes sessions that ended more than a day ago (run by the server's minute sweep). */
export async function sweepSessions(db: Db, now: Date): Promise<void> {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  await db
    .delete(sessions)
    .where(or(lt(sessions.expiresAt, cutoff), lt(sessions.revokedAt, cutoff)));
}

/** The session behind an access token is neither revoked nor expired. */
function activeSession(claims: TokenClaims, audience: Audience) {
  return and(
    eq(sessions.id, claims.sessionId),
    eq(sessions.userId, claims.userId),
    eq(sessions.audience, audience),
    isNull(sessions.revokedAt),
    gt(sessions.expiresAt, new Date()),
  );
}

// ---------- request principals ----------

export interface CustomerPrincipal {
  id: string;
  /** From the access token (already checked against the database). */
  tokenVersion: number;
}

export interface AdminPrincipal {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: UserStatus;
  permissions: Permission[];
  tokenVersion: number;
}

const customers = new WeakMap<Request, CustomerPrincipal>();
const admins = new WeakMap<Request, AdminPrincipal>();

/** The signed-in customer, if any (set by optionalCustomer / requireCustomer). */
export function currentCustomer(req: Request): CustomerPrincipal | null {
  return customers.get(req) ?? null;
}

/** The signed-in admin (set by requireAdmin). */
export function currentAdmin(req: Request): AdminPrincipal {
  const admin = admins.get(req);
  if (!admin) throw new Error('currentAdmin() used on a route without requireAdmin');
  return admin;
}

/**
 * The customer behind the access cookie, if their session, account and token version all still
 * hold: signing out or changing the password ends access at once, not 15 minutes later.
 */
async function customerFrom(
  req: Request,
  env: Env,
  db: Db,
): Promise<{ principal: CustomerPrincipal | null; signedToken: boolean }> {
  const claims = await verifyToken(
    env,
    'customer',
    'access',
    readCookie(req, COOKIES.customer.access.name),
  );
  if (!claims) return { principal: null, signedToken: false };
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(sessions, activeSession(claims, 'customer'))
    .where(
      and(
        eq(users.id, claims.userId),
        eq(users.role, 'customer'),
        eq(users.status, 'active'),
        eq(users.tokenVersion, claims.tokenVersion),
      ),
    )
    .limit(1);
  return {
    principal: row ? { id: row.id, tokenVersion: claims.tokenVersion } : null,
    signedToken: true,
  };
}

/** Reads the customer access cookie if present; never rejects (a stale one means a guest). */
export function optionalCustomer(env: Env, db: Db): RequestHandler {
  return async (req, _res, next) => {
    const { principal } = await customerFrom(req, env, db);
    if (principal) customers.set(req, principal);
    next();
  };
}

export function requireCustomer(env: Env, db: Db): RequestHandler {
  return async (req, _res, next) => {
    const { principal, signedToken } = await customerFrom(req, env, db);
    if (!principal) {
      // A genuine token whose session, account or version no longer holds.
      next(
        signedToken
          ? unauthorized('Your session has ended. Please sign in again.', 'session_expired')
          : unauthorized(),
      );
      return;
    }
    customers.set(req, principal);
    next();
  };
}

/**
 * Admin guard. The admin and their session are re-read from the database on every request, so
 * a disabled admin, a changed role, a bumped token_version or a signed-out device is rejected
 * immediately (section 10).
 */
export function requireAdmin(env: Env, db: Db, permission?: Permission): RequestHandler {
  return async (req, _res, next) => {
    const claims = await verifyToken(
      env,
      'admin',
      'access',
      readCookie(req, COOKIES.admin.access.name),
    );
    if (!claims) {
      next(unauthorized('Please sign in to the admin.'));
      return;
    }
    const [row] = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        status: users.status,
        permissions: users.permissions,
        tokenVersion: users.tokenVersion,
      })
      .from(users)
      .innerJoin(sessions, activeSession(claims, 'admin'))
      .where(eq(users.id, claims.userId))
      .limit(1);
    if (
      !row ||
      !isStaff(row.role) ||
      row.status !== 'active' ||
      row.tokenVersion !== claims.tokenVersion
    ) {
      next(unauthorized('Your admin session has ended. Please sign in again.'));
      return;
    }
    if (permission && !hasPermission(row, permission)) {
      next(forbidden());
      return;
    }
    admins.set(req, row);
    next();
  };
}

export function requireSuperAdmin(): RequestHandler {
  return (req, _res, next) => {
    const admin = admins.get(req);
    if (admin?.role !== 'super_admin') {
      next(forbidden());
      return;
    }
    next();
  };
}
