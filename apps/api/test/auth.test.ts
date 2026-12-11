import { PERMISSIONS } from '@bb/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditLogs, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/auth';
import {
  TEST_OWNER,
  adminOf,
  client,
  cookiesOf,
  createTestApi,
  errorOf,
  RELAXED_LIMITS,
  userOf,
  type TestApi,
} from './helpers';

let api: TestApi;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(async () => {
  await api.close();
});

const riya = { name: 'Riya Sharma', email: 'Riya@Example.com', password: 'blush-and-bae-1' };

describe('customer auth', () => {
  it('registers, sets httpOnly cookies and returns the user without secrets', async () => {
    const c = client(api.app);
    const res = await c.post('/api/auth/register', { ...riya, phone: '+91 98765 43210' });
    expect(res.status).toBe(201);
    expect(userOf(res)).toMatchObject({
      email: 'riya@example.com',
      name: 'Riya Sharma',
      phone: '9876543210',
      phoneVerified: false,
      hasPassword: true,
    });
    // No hash, no token: only the hasPassword flag mentions passwords.
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password_hash|\$2[aby]\$|token/i);

    const cookies = cookiesOf(res);
    const at = cookies.get('bb_at') ?? '';
    const rt = cookies.get('bb_rt') ?? '';
    expect(at).toMatch(/HttpOnly/);
    expect(at).toMatch(/SameSite=Lax/);
    expect(at).toMatch(/Path=\//);
    expect(rt).toMatch(/Path=\/api\/auth/);
    expect(rt).toMatch(/HttpOnly/);

    const me = await c.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(userOf(me).email).toBe('riya@example.com');
  });

  it('refuses a second account for the same email (any case)', async () => {
    const res = await client(api.app).post('/api/auth/register', {
      ...riya,
      email: 'RIYA@example.com',
    });
    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe('email_taken');
  });

  it('validates with the shared schema and returns field errors', async () => {
    const res = await client(api.app).post('/api/auth/register', {
      name: 'R',
      email: 'nope',
      password: 'short',
    });
    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('validation');
    expect(Object.keys(errorOf(res).fields ?? {})).toEqual(
      expect.arrayContaining(['name', 'email', 'password']),
    );
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const wrong = await client(api.app).post('/api/auth/login', {
      email: riya.email,
      password: 'wrong-password',
    });
    const unknown = await client(api.app).post('/api/auth/login', {
      email: 'nobody@example.com',
      password: 'whatever-1',
    });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(cookiesOf(wrong).size).toBe(0);
  });

  it('logs in, refreshes (rotating cookies) and logs out', async () => {
    const c = client(api.app);
    const login = await c.post('/api/auth/login', {
      email: 'riya@example.com',
      password: riya.password,
    });
    expect(login.status).toBe(200);
    const refreshed = await c.post('/api/auth/refresh');
    expect(refreshed.status).toBe(200);
    expect(cookiesOf(refreshed).has('bb_at')).toBe(true);
    const out = await c.post('/api/auth/logout');
    expect(out.status).toBe(200);
    expect(cookiesOf(out).get('bb_at')).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect((await c.get('/api/auth/me')).status).toBe(401);
  });

  it('rejects a tampered or missing refresh token', async () => {
    const res = await request(api.app)
      .post('/api/auth/refresh')
      .set('x-bb-client', 'web')
      .set('cookie', 'bb_rt=not-a-real-token');
    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('session_expired');
  });

  it('does not let staff sign in through the customer login', async () => {
    const res = await client(api.app).post('/api/auth/login', {
      email: TEST_OWNER.email,
      password: TEST_OWNER.password,
    });
    expect(res.status).toBe(401);
  });

  it('resets a password with a single-use, expiring link and signs out other sessions', async () => {
    const old = client(api.app);
    await old.post('/api/auth/login', { email: 'riya@example.com', password: riya.password });

    api.sent.length = 0;
    const forgot = await client(api.app).post('/api/auth/forgot', { email: 'riya@example.com' });
    expect(forgot.body).toEqual({ ok: true });
    expect(api.sent).toHaveLength(1);
    const url = new URL(api.sent[0]?.resetUrl ?? '');
    expect(url.origin + url.pathname).toBe('http://localhost:3000/reset-password');
    const token = url.searchParams.get('token') ?? '';

    const reset = await client(api.app).post('/api/auth/reset', {
      token,
      password: 'a-new-password-2',
    });
    expect(reset.status).toBe(200);
    const again = await client(api.app).post('/api/auth/reset', {
      token,
      password: 'yet-another-pass-3',
    });
    expect(again.status).toBe(400);
    expect(errorOf(again).code).toBe('invalid_token');

    // The old session's refresh token is now stale (token_version bumped).
    expect((await old.post('/api/auth/refresh')).status).toBe(401);
    const login = await client(api.app).post('/api/auth/login', {
      email: 'riya@example.com',
      password: 'a-new-password-2',
    });
    expect(login.status).toBe(200);
  });

  it('answers "forgot" the same way for unknown emails and sends nothing', async () => {
    api.sent.length = 0;
    const res = await client(api.app).post('/api/auth/forgot', { email: 'ghost@example.com' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(api.sent).toHaveLength(0);
  });
});

describe('admin auth', () => {
  it('signs the owner in with separate admin cookies and audits it', async () => {
    const c = client(api.app);
    const res = await c.post('/api/admin/auth/login', {
      email: TEST_OWNER.email,
      password: TEST_OWNER.password,
    });
    expect(res.status).toBe(200);
    expect(adminOf(res)).toMatchObject({ email: TEST_OWNER.email, role: 'super_admin' });
    // The owner has every permission.
    expect(adminOf(res).permissions).toEqual([...PERMISSIONS]);
    const cookies = cookiesOf(res);
    expect(cookies.get('bb_admin_at')).toMatch(/Path=\/api\/admin;/);
    expect(cookies.get('bb_admin_rt')).toMatch(/Path=\/api\/admin\/auth/);
    expect(cookies.has('bb_at')).toBe(false);

    const me = await c.get('/api/admin/auth/me');
    expect(me.status).toBe(200);
    const audit = await api.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'admin.sign_in'));
    expect(audit.some((a) => a.actorEmail === TEST_OWNER.email)).toBe(true);
  });

  it('keeps customer and admin sessions apart', async () => {
    const customer = client(api.app);
    await customer.post('/api/auth/register', {
      name: 'Meher K',
      email: 'meher@example.com',
      password: 'meher-password-1',
    });
    expect((await customer.get('/api/admin/auth/me')).status).toBe(401);

    const admin = client(api.app);
    await admin.post('/api/admin/auth/login', {
      email: TEST_OWNER.email,
      password: TEST_OWNER.password,
    });
    expect((await admin.get('/api/auth/me')).status).toBe(401);
  });

  it('re-reads the admin on every request: disabling them ends the session at once', async () => {
    await api.db.insert(users).values({
      email: 'asha@blushandbae.test',
      name: 'Asha',
      passwordHash: await hashPassword('asha-password-1'),
      role: 'admin',
      permissions: ['orders'],
    });
    const c = client(api.app);
    const login = await c.post('/api/admin/auth/login', {
      email: 'asha@blushandbae.test',
      password: 'asha-password-1',
    });
    expect(login.status).toBe(200);
    expect(adminOf(login).permissions).toEqual(['orders']);
    expect((await c.get('/api/admin/auth/me')).status).toBe(200);

    await api.db
      .update(users)
      .set({ status: 'disabled' })
      .where(eq(users.email, 'asha@blushandbae.test'));
    expect((await c.get('/api/admin/auth/me')).status).toBe(401);
    expect((await c.post('/api/admin/auth/refresh')).status).toBe(401);
    const again = await client(api.app).post('/api/admin/auth/login', {
      email: 'asha@blushandbae.test',
      password: 'asha-password-1',
    });
    expect(again.status).toBe(401);
  });

  it('"sign out everywhere" invalidates every session', async () => {
    const a = client(api.app);
    const b = client(api.app);
    await a.post('/api/admin/auth/login', {
      email: TEST_OWNER.email,
      password: TEST_OWNER.password,
    });
    await b.post('/api/admin/auth/login', {
      email: TEST_OWNER.email,
      password: TEST_OWNER.password,
    });
    expect((await a.post('/api/admin/auth/logout-all')).status).toBe(200);
    expect((await b.get('/api/admin/auth/me')).status).toBe(401);
    expect((await b.post('/api/admin/auth/refresh')).status).toBe(401);
  });

  it('refreshes an admin session', async () => {
    const c = client(api.app);
    await c.post('/api/admin/auth/login', {
      email: TEST_OWNER.email,
      password: TEST_OWNER.password,
    });
    const res = await c.post('/api/admin/auth/refresh');
    expect(res.status).toBe(200);
    expect(cookiesOf(res).has('bb_admin_at')).toBe(true);
  });
});

describe('rate limits', () => {
  it('blocks repeated login attempts with 429', async () => {
    const limited = await createTestApi({
      seed: false,
      rateLimits: {
        ...RELAXED_LIMITS,
        auth: { windowMs: 60_000, limit: 3 },
      },
    });
    try {
      const c = client(limited.app);
      const statuses: number[] = [];
      for (let i = 0; i < 4; i++) {
        statuses.push(
          (await c.post('/api/auth/login', { email: 'x@example.com', password: 'whatever-1' }))
            .status,
        );
      }
      expect(statuses).toEqual([401, 401, 401, 429]);
    } finally {
      await limited.close();
    }
  });
});
