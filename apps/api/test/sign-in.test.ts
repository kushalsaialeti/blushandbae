/**
 * Customer sign-in methods (owner request 2026-12-10): the owner's switch, Google (against a fake
 * identity provider), phone codes, and what checkout and the wishlist require.
 */
import type { AdminAuthSettingsResponse, AuthMethodsResponse, OtpVerifyResponse } from '@bb/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { otpCodes, sessions, users } from '../src/db/schema';
import type { GoogleAuth, GoogleIdentity } from '../src/services/google';
import { GoogleAuthError } from '../src/services/google';
import { OTP_HOURLY_LIMIT } from '../src/services/otp';
import {
  client,
  cookiesOf,
  createTestApi,
  errorOf,
  TEST_OWNER,
  userOf,
  type TestApi,
} from './helpers';

/** A stand-in for Google: hands out the identity the test sets, checks the nonce round trip. */
function fakeGoogle() {
  const state = { identity: null as GoogleIdentity | null, fail: false, lastNonce: '' };
  const google: GoogleAuth = {
    authorizationUrl: ({ state: s, nonce, codeChallenge }) => {
      state.lastNonce = nonce;
      return `https://accounts.google.test/auth?state=${s}&code_challenge=${codeChallenge}`;
    },
    exchange: ({ nonce, codeVerifier }) => {
      if (state.fail || !state.identity) return Promise.reject(new GoogleAuthError('refused'));
      if (nonce !== state.lastNonce || codeVerifier.length < 43) {
        return Promise.reject(new GoogleAuthError('bad round trip'));
      }
      return Promise.resolve(state.identity);
    },
  };
  return { google, state };
}

const ALL_ON = { emailPassword: true, google: true, phoneOtp: true };

let api: TestApi;
const fake = fakeGoogle();
beforeAll(async () => {
  api = await createTestApi({ google: fake.google });
});
afterAll(async () => {
  await api.close();
});
beforeEach(async () => {
  await api.setAuth(ALL_ON);
});

const methods = async () =>
  ((await request(api.app).get('/api/auth/methods')).body as AuthMethodsResponse).methods;

/** Runs the Google round trip in `c`; returns the final redirect. */
async function googleSignIn(c: ReturnType<typeof client>, next = '/checkout') {
  const start = await c.get(`/api/auth/google/start?next=${encodeURIComponent(next)}`);
  expect(start.status).toBe(303);
  const location = String(start.headers.location);
  const st = new URL(location).searchParams.get('state') ?? '';
  return c.get(`/api/auth/google/callback?code=abc&state=${st}`);
}

describe('the sign-in switch', () => {
  it('shows only what is on and configured, and never leaves nothing', async () => {
    expect(await methods()).toEqual(ALL_ON);
    await api.setAuth({ emailPassword: false, google: true, phoneOtp: false });
    expect(await methods()).toEqual({ emailPassword: false, google: true, phoneOtp: false });

    // Google on but not configured: email and password stays open so nobody is locked out.
    const bare = await createTestApi({ google: null });
    try {
      await bare.setAuth({ emailPassword: false, google: true, phoneOtp: false });
      const live = (await request(bare.app).get('/api/auth/methods')).body as AuthMethodsResponse;
      expect(live.methods).toEqual({ emailPassword: true, google: false, phoneOtp: false });
    } finally {
      await bare.close();
    }
  });

  it('refuses a switched-off method on the server, not just in the page', async () => {
    await api.setAuth({ emailPassword: false, google: true, phoneOtp: false });
    const reg = await client(api.app).post('/api/auth/register', {
      name: 'riya',
      email: 'off@example.com',
      password: 'a-long-password',
    });
    expect(reg.status).toBe(403);
    expect(errorOf(reg).code).toBe('method_disabled');
    const login = await client(api.app).post('/api/auth/login', {
      email: 'off@example.com',
      password: 'a-long-password',
    });
    expect(login.status).toBe(403);
    const otp = await client(api.app).post('/api/auth/otp/request', { phone: '9876500001' });
    expect(otp.status).toBe(403);
  });

  it('is the owner’s to change (settings permission), and can’t switch on what isn’t set up', async () => {
    const owner = client(api.app);
    await owner.post('/api/admin/auth/login', TEST_OWNER);
    const got = (await owner.get('/api/admin/settings/auth')).body as AdminAuthSettingsResponse;
    expect(got.configured).toEqual({ emailPassword: true, google: true, phoneOtp: true });

    const put = (body: object) =>
      owner.agent.put('/api/admin/settings/auth').set('x-bb-client', 'web').send(body);
    const none = await put({ emailPassword: false, google: false, phoneOtp: false });
    expect(none.status).toBe(400);
    const saved = await put({ emailPassword: false, google: true, phoneOtp: false });
    expect(saved.status).toBe(200);
    expect((saved.body as AdminAuthSettingsResponse).live).toEqual({
      emailPassword: false,
      google: true,
      phoneOtp: false,
    });
    expect(await methods()).toEqual({ emailPassword: false, google: true, phoneOtp: false });
    expect((await request(api.app).put('/api/admin/settings/auth').send({})).status).toBe(403);

    const bare = await createTestApi({ google: null });
    try {
      const o = client(bare.app);
      await o.post('/api/admin/auth/login', TEST_OWNER);
      await bare.setAuth({ emailPassword: true, google: false, phoneOtp: false });
      const res = await o.agent
        .put('/api/admin/settings/auth')
        .set('x-bb-client', 'web')
        .send({ emailPassword: true, google: true, phoneOtp: false });
      expect(res.status).toBe(422);
      expect(errorOf(res).code).toBe('not_configured');
    } finally {
      await bare.close();
    }
  });
});

describe('Google sign-in', () => {
  it('makes an account from a verified Google identity and lands on `next`', async () => {
    fake.state.identity = {
      sub: 'g-new-1',
      email: 'New.Shopper@Gmail.com'.toLowerCase(),
      emailVerified: true,
      name: 'New Shopper',
    };
    const c = client(api.app);
    const start = await c.get('/api/auth/google/start?next=/checkout');
    const cookie = cookiesOf(start).get('bb_oauth') ?? '';
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\/api\/auth\/google/);
    const location = new URL(String(start.headers.location));
    expect(location.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const done = await c.get(
      `/api/auth/google/callback?code=abc&state=${location.searchParams.get('state') ?? ''}`,
    );
    expect(done.status).toBe(303);
    expect(done.headers.location).toBe('http://localhost:3000/checkout');
    const me = await c.get('/api/auth/me');
    expect(userOf(me)).toMatchObject({ email: 'new.shopper@gmail.com', name: 'New Shopper' });
    expect(me.body).toMatchObject({ user: { hasPassword: false } });

    // The same Google account again: the same shop account.
    const again = client(api.app);
    await googleSignIn(again);
    expect(userOf(await again.get('/api/auth/me')).id).toBe(userOf(me).id);
  });

  it('rejects a wrong or replayed state, a refusal, and an unverified email', async () => {
    fake.state.identity = { sub: 'g-x', email: 'x@gmail.com', emailVerified: true, name: 'x' };
    const c = client(api.app);
    await c.get('/api/auth/google/start');
    const wrong = await c.get('/api/auth/google/callback?code=abc&state=forged');
    expect(wrong.headers.location).toMatch(/\/login\?error=google_failed/);

    // No state cookie at all (another browser): refused.
    const stranger = await client(api.app).get('/api/auth/google/callback?code=abc&state=forged');
    expect(stranger.headers.location).toMatch(/error=google_failed/);

    const cancelled = client(api.app);
    const s = await cancelled.get('/api/auth/google/start');
    const st = new URL(String(s.headers.location)).searchParams.get('state') ?? '';
    const res = await cancelled.get(`/api/auth/google/callback?error=access_denied&state=${st}`);
    expect(res.headers.location).toMatch(/error=google_cancelled/);

    fake.state.identity = { sub: 'g-u', email: 'u@gmail.com', emailVerified: false, name: 'u' };
    const unverified = await googleSignIn(client(api.app));
    expect(unverified.headers.location).toMatch(/error=google_unverified/);
  });

  it('links an existing account; an unproven password on that email stops working', async () => {
    // Someone registered with this email (never proven) and chose a password.
    const squatter = client(api.app);
    await squatter.post('/api/auth/register', {
      name: 'someone',
      email: 'owner.of.inbox@gmail.com',
      password: 'squatter-password',
    });
    fake.state.identity = {
      sub: 'g-real-owner',
      email: 'owner.of.inbox@gmail.com',
      emailVerified: true,
      name: 'Real Owner',
    };
    const real = client(api.app);
    await googleSignIn(real);
    expect(userOf(await real.get('/api/auth/me')).email).toBe('owner.of.inbox@gmail.com');

    // The old password and the old session are gone.
    expect((await squatter.get('/api/auth/me')).status).toBe(401);
    const login = await client(api.app).post('/api/auth/login', {
      email: 'owner.of.inbox@gmail.com',
      password: 'squatter-password',
    });
    expect(login.status).toBe(401);
    const [u] = await api.db
      .select()
      .from(users)
      .where(eq(users.email, 'owner.of.inbox@gmail.com'));
    expect(u).toMatchObject({ googleSub: 'g-real-owner', passwordHash: null });
    expect(u?.emailVerifiedAt).not.toBeNull();
  });

  it('never signs in to a staff account', async () => {
    fake.state.identity = {
      sub: 'g-owner',
      email: TEST_OWNER.email,
      emailVerified: true,
      name: 'owner',
    };
    const res = await googleSignIn(client(api.app));
    expect(res.headers.location).toMatch(/error=account_unavailable/);
  });

  it('is unavailable when switched off', async () => {
    await api.setAuth({ emailPassword: true, google: false, phoneOtp: false });
    const res = await client(api.app).get('/api/auth/google/start?next=/wishlist');
    expect(res.headers.location).toBe(
      'http://localhost:3000/login?error=google_unavailable&next=%2Fwishlist',
    );
  });

  it('only redirects to paths on this site', async () => {
    fake.state.identity = {
      sub: 'g-next',
      email: 'next@gmail.com',
      emailVerified: true,
      name: 'n',
    };
    for (const evil of ['//evil.example', 'https://evil.example', '/\\evil.example']) {
      const res = await googleSignIn(client(api.app), evil);
      expect(res.headers.location).toBe('http://localhost:3000/account');
    }
  });
});

describe('phone sign-in', () => {
  const lastCode = (phone: string) =>
    [...api.codes].reverse().find((c) => c.phone === phone)?.code ?? '';

  it('signs up a new number: code → name and email → signed in, number verified', async () => {
    const c = client(api.app);
    const req = await c.post('/api/auth/otp/request', { phone: '+91 98765 11111' });
    expect(req.status).toBe(200);
    expect(req.body).toMatchObject({ ok: true, expiresIn: 600, resendIn: 30 });
    const code = lastCode('9876511111');
    expect(code).toMatch(/^\d{6}$/);
    // Only a keyed hash is stored.
    const rows = await api.db.select().from(otpCodes).where(eq(otpCodes.phone, '9876511111'));
    expect(JSON.stringify(rows)).not.toContain(code);

    const verified = await c.post('/api/auth/otp/verify', { phone: '9876511111', code });
    expect(verified.body).toEqual({ status: 'needs_details' } satisfies OtpVerifyResponse);
    // The code is used up.
    expect((await c.post('/api/auth/otp/verify', { phone: '9876511111', code })).status).toBe(400);

    // Without the proof cookie (another browser) completing is refused.
    const other = await client(api.app).post('/api/auth/otp/complete', {
      name: 'meher',
      email: 'meher@example.com',
    });
    expect(other.status).toBe(401);

    const done = await c.post('/api/auth/otp/complete', {
      name: 'meher',
      email: 'meher@example.com',
    });
    expect(done.status).toBe(201);
    expect(userOf(done)).toMatchObject({ phone: '9876511111', phoneVerified: true });

    // Next time the code alone signs in.
    const back = client(api.app);
    await api.db.delete(otpCodes); // skip the 30 s resend wait
    await back.post('/api/auth/otp/request', { phone: '9876511111' });
    const again = await back.post('/api/auth/otp/verify', {
      phone: '9876511111',
      code: lastCode('9876511111'),
    });
    expect(again.body).toMatchObject({ status: 'signed_in', user: { email: 'meher@example.com' } });
    expect((await back.get('/api/auth/me')).status).toBe(200);
  });

  it('stops a code after 5 wrong guesses and limits how often codes are sent', async () => {
    const c = client(api.app);
    await c.post('/api/auth/otp/request', { phone: '9876522222' });
    const code = lastCode('9876522222');
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const r = await c.post('/api/auth/otp/verify', { phone: '9876522222', code: wrong });
      expect(errorOf(r).code).toBe('invalid_code');
    }
    expect((await c.post('/api/auth/otp/verify', { phone: '9876522222', code })).status).toBe(400);

    const soon = await c.post('/api/auth/otp/request', { phone: '9876522222' });
    expect(soon.status).toBe(429);
    expect(errorOf(soon).code).toBe('otp_cooldown');

    // Hourly cap per number, however the resend wait is dodged.
    for (let i = 0; i < OTP_HOURLY_LIMIT; i++) {
      await api.db
        .update(otpCodes)
        .set({ createdAt: new Date(Date.now() - 60_000) })
        .where(eq(otpCodes.phone, '9876533333'));
      await c.post('/api/auth/otp/request', { phone: '9876533333' });
    }
    await api.db
      .update(otpCodes)
      .set({ createdAt: new Date(Date.now() - 60_000) })
      .where(eq(otpCodes.phone, '9876533333'));
    const capped = await c.post('/api/auth/otp/request', { phone: '9876533333' });
    expect(errorOf(capped).code).toBe('otp_limit');
  });

  it('a signed-in shopper verifies a number; a new number is unproven again', async () => {
    const c = client(api.app);
    await c.post('/api/auth/register', {
      name: 'kavya',
      email: 'kavya.phone@example.com',
      password: 'kavya-password-1',
    });
    await c.post('/api/me/phone/otp', { phone: '9876544444' });
    const res = await c.post('/api/me/phone/verify', {
      phone: '9876544444',
      code: [...api.codes].reverse().find((x) => x.phone === '9876544444')?.code ?? '',
    });
    expect(userOf(res)).toMatchObject({ phone: '9876544444', phoneVerified: true });

    // Another account can't take the verified number.
    const other = client(api.app);
    await other.post('/api/auth/register', {
      name: 'tara',
      email: 'tara.phone@example.com',
      password: 'tara-password-1',
    });
    expect(errorOf(await other.post('/api/me/phone/otp', { phone: '9876544444' })).code).toBe(
      'phone_taken',
    );

    const changed = await c.agent
      .patch('/api/me/profile')
      .set('x-bb-client', 'web')
      .send({ name: 'kavya', phone: '9876555555' });
    expect(userOf(changed)).toMatchObject({ phone: '9876555555', phoneVerified: false });
  });
});

describe('what needs an account', () => {
  it('checkout, paying and the wishlist; browsing and quotes do not', async () => {
    const guest = client(api.app);
    expect((await guest.post('/api/orders', {})).status).toBe(401);
    expect((await guest.post('/api/orders/BB10001/pay')).status).toBe(401);
    expect((await guest.post('/api/payments/verify', {})).status).toBe(401);
    expect((await guest.post('/api/payments/failed', {})).status).toBe(401);
    expect((await guest.get('/api/me/wishlist')).status).toBe(401);
    expect((await guest.post('/api/me/wishlist', {})).status).toBe(401);
    expect((await guest.get('/api/catalog/products')).status).toBe(200);
    expect((await guest.post('/api/checkout/quote', { items: [] })).status).not.toBe(401);
  });

  it('a signed-out session can’t place an order', async () => {
    const c = client(api.app);
    await c.post('/api/auth/register', {
      name: 'gone',
      email: 'gone@example.com',
      password: 'gone-password-1',
    });
    await api.db.delete(sessions);
    const res = await c.post('/api/orders', {});
    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('session_expired');
  });
});
