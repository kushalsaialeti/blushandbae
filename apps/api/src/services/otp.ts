/**
 * Phone sign-in codes. A 6-digit code is sent by WhatsApp (an approved AUTHENTICATION template
 * with a copy-code button, Meta Cloud API) or, in development, printed in the API log. Only a
 * keyed hash of each code is stored; a code works once, for 10 minutes and 5 guesses, and a
 * newer code retires the older ones.
 */
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { OTP_LENGTH, OTP_MAX_ATTEMPTS, OTP_RESEND_S, OTP_TTL_S } from '@bb/shared';
import { and, count, desc, eq, gt, isNull, lt, or } from 'drizzle-orm';
import { jwtVerify, SignJWT } from 'jose';
import type { Logger } from 'pino';
import type { Db } from '../db/client';
import { otpCodes } from '../db/schema';
import type { Env } from '../env';
import { HttpError } from '../lib/http';

export type OtpPurpose = 'login' | 'verify';

/** Codes per number per hour (on top of the per-IP auth limit). */
export const OTP_HOURLY_LIMIT = 5;

export class OtpSendError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OtpSendError';
  }
}

export interface OtpSender {
  name: 'console' | 'whatsapp';
  /** `phone` is the 10-digit Indian number. */
  send: (phone: string, code: string) => Promise<void>;
}

/** Development only: the code appears in the API log (the number is masked). */
export function createConsoleOtpSender(logger: Logger): OtpSender {
  return {
    name: 'console',
    send(phone, code) {
      logger.info({ phone: `******${phone.slice(-4)}`, code }, 'sign-in code (console sender)');
      return Promise.resolve();
    },
  };
}

/**
 * WhatsApp Cloud API. The template must be category AUTHENTICATION with a "copy code" button:
 * the code fills the body's {{1}} and the button's URL parameter.
 */
export function createWhatsAppOtpSender(
  config: {
    accessToken: string;
    phoneNumberId: string;
    template: string;
    language: string;
    apiVersion: string;
  },
  fetchImpl: typeof fetch = fetch,
): OtpSender {
  const url = `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`;
  return {
    name: 'whatsapp',
    async send(phone, code) {
      let res: Response;
      try {
        res = await fetchImpl(url, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${config.accessToken}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: `91${phone}`,
            type: 'template',
            template: {
              name: config.template,
              language: { code: config.language },
              components: [
                { type: 'body', parameters: [{ type: 'text', text: code }] },
                {
                  type: 'button',
                  sub_type: 'url',
                  index: '0',
                  parameters: [{ type: 'text', text: code }],
                },
              ],
            },
          }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        throw new OtpSendError('WhatsApp could not be reached.');
      }
      if (!res.ok) throw new OtpSendError(`WhatsApp refused the message (HTTP ${res.status}).`);
    },
  };
}

export function createOtpSender(env: Env, logger: Logger): OtpSender {
  if (env.OTP_PROVIDER === 'whatsapp') {
    // env validation guarantees these for whatsapp.
    return createWhatsAppOtpSender({
      accessToken: env.WHATSAPP_ACCESS_TOKEN ?? '',
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID ?? '',
      template: env.WHATSAPP_OTP_TEMPLATE ?? '',
      language: env.WHATSAPP_OTP_LANGUAGE,
      apiVersion: env.WHATSAPP_API_VERSION,
    });
  }
  return createConsoleOtpSender(logger);
}

/** Shoppers can get codes: a real sender, or the console one outside production. */
export function otpSenderUsable(env: Env, sender: OtpSender): boolean {
  return sender.name !== 'console' || env.NODE_ENV !== 'production';
}

// ---------- codes ----------

function codeKey(env: Pick<Env, 'ORDER_TOKEN_SECRET'>): string {
  return createHmac('sha256', env.ORDER_TOKEN_SECRET).update('otp-code-key').digest('hex');
}

function hashCode(
  env: Pick<Env, 'ORDER_TOKEN_SECRET'>,
  purpose: OtpPurpose,
  phone: string,
  code: string,
) {
  return createHmac('sha256', codeKey(env)).update(`${purpose}:${phone}:${code}`).digest();
}

export function newCode(): string {
  return String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, '0');
}

/** Same phone, purpose and (for verify) account. */
function scope(phone: string, purpose: OtpPurpose, userId: string | null) {
  return and(
    eq(otpCodes.phone, phone),
    eq(otpCodes.purpose, purpose),
    userId ? eq(otpCodes.userId, userId) : isNull(otpCodes.userId),
  );
}

/**
 * Creates and stores a new code (retiring earlier ones), or refuses with 429 while the last one
 * is too fresh or the number has had its hourly share. Returns the code to send.
 */
export async function issueOtp(
  db: Db,
  env: Env,
  input: { phone: string; purpose: OtpPurpose; userId: string | null; now: Date },
): Promise<string> {
  const { phone, purpose, userId, now } = input;
  const hourAgo = new Date(now.getTime() - 60 * 60_000);
  const [last] = await db
    .select({ createdAt: otpCodes.createdAt })
    .from(otpCodes)
    .where(scope(phone, purpose, userId))
    .orderBy(desc(otpCodes.createdAt))
    .limit(1);
  const wait = last
    ? OTP_RESEND_S - Math.floor((now.getTime() - last.createdAt.getTime()) / 1000)
    : 0;
  if (wait > 0) {
    throw new HttpError(
      429,
      'otp_cooldown',
      `Please wait ${wait} seconds before asking for a new code.`,
      undefined,
      { retryIn: wait },
    );
  }
  const [recent] = await db
    .select({ n: count() })
    .from(otpCodes)
    .where(and(eq(otpCodes.phone, phone), gt(otpCodes.createdAt, hourAgo)));
  if ((recent?.n ?? 0) >= OTP_HOURLY_LIMIT) {
    throw new HttpError(
      429,
      'otp_limit',
      'Too many codes for this number. Please try again in an hour.',
    );
  }
  const code = newCode();
  await db.transaction(async (tx) => {
    await tx
      .update(otpCodes)
      .set({ consumedAt: now })
      .where(and(scope(phone, purpose, userId), isNull(otpCodes.consumedAt)));
    await tx.insert(otpCodes).values({
      phone,
      purpose,
      userId,
      codeHash: hashCode(env, purpose, phone, code).toString('hex'),
      expiresAt: new Date(now.getTime() + OTP_TTL_S * 1000),
      createdAt: now,
    });
  });
  return code;
}

/** Checks a code; a right one is used up. Every guess counts against the code. */
export async function verifyOtp(
  db: Db,
  env: Env,
  input: { phone: string; purpose: OtpPurpose; userId: string | null; code: string; now: Date },
): Promise<boolean> {
  const { phone, purpose, userId, code, now } = input;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(otpCodes)
      .where(
        and(
          scope(phone, purpose, userId),
          isNull(otpCodes.consumedAt),
          gt(otpCodes.expiresAt, now),
        ),
      )
      .orderBy(desc(otpCodes.createdAt))
      .limit(1)
      .for('update');
    if (!row || row.attempts >= OTP_MAX_ATTEMPTS) return false;
    const expected = Buffer.from(row.codeHash, 'hex');
    const given = hashCode(env, purpose, phone, code);
    const ok = expected.length === given.length && timingSafeEqual(expected, given);
    await tx
      .update(otpCodes)
      .set(ok ? { attempts: row.attempts + 1, consumedAt: now } : { attempts: row.attempts + 1 })
      .where(eq(otpCodes.id, row.id));
    return ok;
  });
}

/** Removes codes that ended more than a day ago (housekeeping). */
export async function sweepOtpCodes(db: Db, now: Date): Promise<void> {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60_000);
  await db
    .delete(otpCodes)
    .where(or(lt(otpCodes.expiresAt, cutoff), lt(otpCodes.consumedAt, cutoff)));
}

// ---------- "verified number, no account yet" (between verify and complete) ----------

export const PHONE_PROOF_COOKIE = { name: 'bb_phone_proof', path: '/api/auth/otp' } as const;
export const PHONE_PROOF_TTL_S = 15 * 60;
const PROOF_AUDIENCE = 'phone-signup';

function proofKey(env: Pick<Env, 'JWT_REFRESH_SECRET'>): Uint8Array {
  return new TextEncoder().encode(
    createHmac('sha256', env.JWT_REFRESH_SECRET).update('phone-proof-key').digest('hex'),
  );
}

export function signPhoneProof(env: Env, phone: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(phone)
    .setAudience(PROOF_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${PHONE_PROOF_TTL_S}s`)
    .sign(proofKey(env));
}

/** The verified 10-digit number, or null. */
export async function readPhoneProof(env: Env, token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, proofKey(env), {
      audience: PROOF_AUDIENCE,
      algorithms: ['HS256'],
    });
    return typeof payload.sub === 'string' && /^[6-9]\d{9}$/.test(payload.sub) ? payload.sub : null;
  } catch {
    return null;
  }
}
