/**
 * Order access tokens: a signed JWT naming one order, so guests can open their success page and
 * retry a payment without an account (section 7, step 5). Signed with ORDER_TOKEN_SECRET only.
 */
import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';
import type { Env } from '../env';

const ISSUER = 'bb-api';
const AUDIENCE = 'order';
/**
 * The link opens the full order (address, items), and links end up in browser history and
 * screenshots, so it lasts a week. Later: the account's orders, or the track page.
 */
export const ORDER_TOKEN_TTL_S = 7 * 24 * 60 * 60;

const key = (env: Pick<Env, 'ORDER_TOKEN_SECRET'>) =>
  new TextEncoder().encode(env.ORDER_TOKEN_SECRET);

export function signOrderToken(
  env: Pick<Env, 'ORDER_TOKEN_SECRET'>,
  orderNumber: string,
): Promise<string> {
  return new SignJWT({ typ: 'order' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(orderNumber)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ORDER_TOKEN_TTL_S}s`)
    .sign(key(env));
}

/** True only for a valid, unexpired token issued for exactly this order number. */
export async function verifyOrderToken(
  env: Pick<Env, 'ORDER_TOKEN_SECRET'>,
  orderNumber: string,
  token: string | undefined,
): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, key(env), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ['HS256'],
    });
    return payload.typ === 'order' && payload.sub === orderNumber;
  } catch (err: unknown) {
    if (err instanceof joseErrors.JOSEError) return false;
    throw err;
  }
}
