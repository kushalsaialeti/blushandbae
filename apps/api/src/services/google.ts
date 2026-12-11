/**
 * Sign in with Google: OAuth 2.0 authorization code flow with PKCE (S256), a state value against
 * login CSRF and a nonce bound into the ID token. The code is exchanged on the server (the client
 * secret never leaves it) and Google's ID token is verified against Google's published keys:
 * signature, issuer, audience (our client id), expiry and nonce.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { Env } from '../env';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export interface GoogleIdentity {
  /** Google's stable account id. */
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
}

export class GoogleAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleAuthError';
  }
}

export interface GoogleAuth {
  /** The URL to send the browser to. */
  authorizationUrl: (input: { state: string; nonce: string; codeChallenge: string }) => string;
  /** Exchanges the code and returns the verified identity (throws GoogleAuthError). */
  exchange: (input: {
    code: string;
    codeVerifier: string;
    nonce: string;
  }) => Promise<GoogleIdentity>;
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function googleRedirectUri(env: Pick<Env, 'WEB_ORIGIN'>): string {
  return `${env.WEB_ORIGIN.replace(/\/$/, '')}/api/auth/google/callback`;
}

export function createGoogleAuth(
  config: { clientId: string; clientSecret: string; redirectUri: string },
  deps: { fetchImpl?: typeof fetch; keys?: JWTVerifyGetKey } = {},
): GoogleAuth {
  const fetchImpl = deps.fetchImpl ?? fetch;
  // Fetched lazily and cached (with Google's key rotation handled by jose).
  let keys = deps.keys ?? null;
  return {
    authorizationUrl({ state, nonce, codeChallenge }) {
      const url = new URL(AUTH_URL);
      url.search = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: config.redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        nonce,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        prompt: 'select_account',
        access_type: 'online',
      }).toString();
      return url.toString();
    },

    async exchange({ code, codeVerifier, nonce }) {
      let res: Response;
      try {
        res = await fetchImpl(TOKEN_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: config.clientId,
            client_secret: config.clientSecret,
            redirect_uri: config.redirectUri,
            grant_type: 'authorization_code',
            code_verifier: codeVerifier,
          }).toString(),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        throw new GoogleAuthError('Google could not be reached.');
      }
      const body: unknown = await res.json().catch(() => null);
      const idToken =
        typeof body === 'object' && body !== null && 'id_token' in body ? body.id_token : null;
      if (!res.ok || typeof idToken !== 'string') {
        throw new GoogleAuthError(`Google refused the code (HTTP ${res.status}).`);
      }

      keys ??= createRemoteJWKSet(new URL(JWKS_URL));
      let payload: Record<string, unknown>;
      try {
        ({ payload } = await jwtVerify(idToken, keys, {
          issuer: ISSUERS,
          audience: config.clientId,
          algorithms: ['RS256'],
        }));
      } catch {
        throw new GoogleAuthError('Google’s ID token did not verify.');
      }
      if (payload.nonce !== nonce) throw new GoogleAuthError('ID token nonce mismatch.');
      const { sub, email } = payload;
      if (typeof sub !== 'string' || typeof email !== 'string') {
        throw new GoogleAuthError('ID token is missing sub or email.');
      }
      return {
        sub,
        email: email.trim().toLowerCase(),
        emailVerified: payload.email_verified === true,
        name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : null,
      };
    },
  };
}

/** null when Google sign-in is not configured. */
export function createGoogleAuthFromEnv(env: Env): GoogleAuth | null {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return null;
  return createGoogleAuth({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: googleRedirectUri(env),
  });
}
