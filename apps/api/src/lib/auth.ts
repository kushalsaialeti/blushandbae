/**
 * Authentication: bcrypt passwords, JWT access + refresh tokens in httpOnly cookies, and the
 * request guards. Customers and admins use separate secrets, cookie names and paths.
 */
import { randomBytes } from 'node:crypto';
import { hasPermission, isStaff, type Permission, type Role, type UserStatus } from '@bb/shared';
import bcrypt from 'bcryptjs';
import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { users } from '../db/schema';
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
}

export async function signToken(
  env: Env,
  audience: Audience,
  type: TokenType,
  claims: TokenClaims,
  ttlSeconds: number,
): Promise<string> {
  return new SignJWT({ tv: claims.tokenVersion, typ: type })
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
    if (payload.typ !== type || typeof payload.sub !== 'string' || typeof payload.tv !== 'number') {
      return null;
    }
    return { userId: payload.sub, tokenVersion: payload.tv };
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

export async function issueSession(
  res: Response,
  env: Env,
  audience: Audience,
  user: { id: string; tokenVersion: number },
): Promise<void> {
  const c = COOKIES[audience];
  const claims = { userId: user.id, tokenVersion: user.tokenVersion };
  const [access, refresh] = await Promise.all([
    signToken(env, audience, 'access', claims, ACCESS_TTL_S),
    signToken(env, audience, 'refresh', claims, c.refreshTtl),
  ]);
  res.cookie(c.access.name, access, cookieOptions(env, c.access.path, ACCESS_TTL_S));
  res.cookie(c.refresh.name, refresh, cookieOptions(env, c.refresh.path, c.refreshTtl));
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

// ---------- request principals ----------

export interface CustomerPrincipal {
  id: string;
  /** From the access token; account routes compare it with the database. */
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

/** Reads the customer access cookie if present; never rejects. */
export function optionalCustomer(env: Env): RequestHandler {
  return async (req, _res, next) => {
    const claims = await verifyToken(
      env,
      'customer',
      'access',
      readCookie(req, COOKIES.customer.access.name),
    );
    if (claims) customers.set(req, { id: claims.userId, tokenVersion: claims.tokenVersion });
    next();
  };
}

export function requireCustomer(env: Env): RequestHandler {
  return async (req, _res, next) => {
    const claims = await verifyToken(
      env,
      'customer',
      'access',
      readCookie(req, COOKIES.customer.access.name),
    );
    if (!claims) {
      next(unauthorized());
      return;
    }
    customers.set(req, { id: claims.userId, tokenVersion: claims.tokenVersion });
    next();
  };
}

/**
 * Admin guard. The admin is re-read from the database on every request, so a disabled admin, a
 * changed role or a bumped token_version is rejected immediately (section 10).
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
