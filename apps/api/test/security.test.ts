/**
 * Security hardening (sprint 1): server-side sessions with refresh rotation, per-email login
 * limits, shared rate-limit counters, real client IPs behind proxies, and internal renders.
 */
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { categories, sessions, users } from '../src/db/schema';
import { createLogger } from '../src/lib/logger';
import {
  TEST_OWNER,
  client,
  cookiesOf,
  createTestApi,
  errorOf,
  RELAXED_LIMITS,
  type TestApi,
} from './helpers';

let api: TestApi;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(async () => {
  await api.close();
});

/** "name=value" of a Set-Cookie header, to replay a cookie later. */
function cookiePair(res: { headers: Record<string, unknown> }, name: string): string {
  const raw = cookiesOf(res).get(name);
  if (!raw) throw new Error(`no ${name} cookie`);
  return raw.split(';')[0] ?? '';
}

let seq = 0;
async function newCustomer() {
  seq += 1;
  const email = `sess${seq}@example.com`;
  const password = 'a-long-password-1';
  const c = client(api.app);
  const res = await c.post('/api/auth/register', { name: 'Sess Bae', email, password });
  expect(res.status).toBe(201);
  return { c, email, password, res };
}

const replay = (path: string, cookie: string) =>
  request(api.app).post(path).set('x-bb-client', 'web').set('cookie', cookie);

describe('server-side sessions', () => {
  it('signing out revokes the device: its old cookies stop working at once', async () => {
    const { c, res } = await newCustomer();
    const at = cookiePair(res, 'bb_at');
    const rt = cookiePair(res, 'bb_rt');
    expect((await request(api.app).get('/api/auth/me').set('cookie', at)).status).toBe(200);

    expect((await c.post('/api/auth/logout')).status).toBe(200);

    // A copy of the cookies taken before sign-out is useless now (not just in 15 minutes).
    const me = await request(api.app).get('/api/auth/me').set('cookie', at);
    expect(me.status).toBe(401);
    expect(errorOf(me).code).toBe('session_expired');
    expect((await replay('/api/auth/refresh', rt)).status).toBe(401);
  });

  it('rotates the refresh token, and a stolen old one revokes the whole session', async () => {
    const { res, email } = await newCustomer();
    const rt1 = cookiePair(res, 'bb_rt');
    const first = await replay('/api/auth/refresh', rt1);
    expect(first.status).toBe(200);
    const rt2 = cookiePair(first, 'bb_rt');
    expect(rt2).not.toBe(rt1);

    // Past the two-tabs grace window, the old token is a copy in someone else's hands.
    const [u] = await api.db.select().from(users).where(eq(users.email, email));
    await api.db
      .update(sessions)
      .set({ rotatedAt: new Date(Date.now() - 5 * 60_000) })
      .where(eq(sessions.userId, u?.id ?? ''));
    const stolen = await replay('/api/auth/refresh', rt1);
    expect(stolen.status).toBe(401);
    // ...and the real owner's newer token is revoked with it, so the thief can't stay in.
    expect((await replay('/api/auth/refresh', rt2)).status).toBe(401);
    const [s] = await api.db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, u?.id ?? ''));
    expect(s?.revokedAt).not.toBeNull();
  });

  it('lets two tabs refresh at once: the older token gets an access cookie only', async () => {
    const { res } = await newCustomer();
    const rt1 = cookiePair(res, 'bb_rt');
    expect((await replay('/api/auth/refresh', rt1)).status).toBe(200);
    const second = await replay('/api/auth/refresh', rt1);
    expect(second.status).toBe(200);
    expect(cookiesOf(second).has('bb_at')).toBe(true);
    expect(cookiesOf(second).has('bb_rt')).toBe(false);
  });

  it('a password change ends other devices immediately, also on order routes', async () => {
    const a = await newCustomer();
    const other = client(api.app);
    const login = await other.post('/api/auth/login', { email: a.email, password: a.password });
    const otherAt = cookiePair(login, 'bb_at');

    const changed = await a.c.post('/api/me/password', {
      currentPassword: a.password,
      newPassword: 'a-brand-new-password-2',
    });
    expect(changed.status).toBe(200);
    expect((await request(api.app).get('/api/me/orders').set('cookie', otherAt)).status).toBe(401);
    // The device that changed it keeps working with its fresh session.
    expect((await a.c.get('/api/me/orders')).status).toBe(200);
  });

  it('admin sign-out revokes that admin session on the server', async () => {
    const c = client(api.app);
    const login = await c.post('/api/admin/auth/login', {
      email: TEST_OWNER.email,
      password: TEST_OWNER.password,
    });
    expect(login.status).toBe(200);
    const at = cookiePair(login, 'bb_admin_at');
    expect((await request(api.app).get('/api/admin/auth/me').set('cookie', at)).status).toBe(200);
    await c.post('/api/admin/auth/logout');
    expect((await request(api.app).get('/api/admin/auth/me').set('cookie', at)).status).toBe(401);
  });
});

describe('per-email sign-in limits', () => {
  it('locks one email after repeated wrong passwords, whatever the IP; others still sign in', async () => {
    const limited = await createTestApi({
      rateLimits: { ...RELAXED_LIMITS, loginEmail: { windowMs: 60_000, limit: 3 } },
      env: { TRUST_PROXY: '1' },
    });
    try {
      const c = client(limited.app);
      const email = 'target@example.com';
      await c.post('/api/auth/register', { name: 'Target', email, password: 'right-password-1' });
      const statuses: number[] = [];
      for (let i = 0; i < 4; i++) {
        const res = await request(limited.app)
          .post('/api/auth/login')
          .set('x-bb-client', 'web')
          // Every attempt from a "different" IP: the per-IP limit alone wouldn't stop this.
          .set('x-forwarded-for', `10.0.0.${i + 1}`)
          .send({ email: 'TARGET@example.com', password: 'wrong-password-1' });
        statuses.push(res.status);
      }
      expect(statuses).toEqual([401, 401, 401, 429]);
      // Right password, but the email is locked for the window.
      expect(
        (await c.post('/api/auth/login', { email, password: 'right-password-1' })).status,
      ).toBe(429);
      // Another account is unaffected, and unknown emails answer the same way (no enumeration).
      expect(
        (await c.post('/api/auth/login', { email: 'other@example.com', password: 'whatever-12' }))
          .status,
      ).toBe(401);
    } finally {
      await limited.close();
    }
  });

  it('does not count successful sign-ins', async () => {
    const limited = await createTestApi({
      rateLimits: { ...RELAXED_LIMITS, loginEmail: { windowMs: 60_000, limit: 2 } },
    });
    try {
      const c = client(limited.app);
      const body = { email: 'happy@example.com', password: 'right-password-1' };
      await c.post('/api/auth/register', { name: 'Happy', ...body });
      for (let i = 0; i < 4; i++) {
        expect((await c.post('/api/auth/login', body)).status).toBe(200);
      }
    } finally {
      await limited.close();
    }
  });

  it('locks an admin email sooner, and limits forgot-password emails per address', async () => {
    const limited = await createTestApi({
      rateLimits: {
        ...RELAXED_LIMITS,
        adminLoginEmail: { windowMs: 60_000, limit: 2 },
        forgotEmail: { windowMs: 60_000, limit: 2 },
      },
    });
    try {
      const c = client(limited.app);
      const wrong = { email: TEST_OWNER.email, password: 'not-the-password-1' };
      const admin = [];
      for (let i = 0; i < 3; i++) admin.push((await c.post('/api/admin/auth/login', wrong)).status);
      expect(admin).toEqual([401, 401, 429]);

      const forgot = [];
      for (let i = 0; i < 3; i++) {
        forgot.push((await c.post('/api/auth/forgot', { email: 'someone@example.com' })).status);
      }
      expect(forgot).toEqual([200, 200, 429]);
    } finally {
      await limited.close();
    }
  });
});

describe('rate-limit counters', () => {
  it('are shared by every API instance on the same database', async () => {
    const limited = await createTestApi({
      seed: false,
      rateLimits: { ...RELAXED_LIMITS, auth: { windowMs: 60_000, limit: 3 } },
    });
    try {
      const second = createApp({
        env: limited.env,
        logger: createLogger(limited.env),
        db: limited.db,
        rateLimits: { ...RELAXED_LIMITS, auth: { windowMs: 60_000, limit: 3 } },
      });
      const body = { email: 'x@example.com', password: 'whatever-1' };
      const one = client(limited.app);
      const two = client(second);
      const statuses = [
        (await one.post('/api/auth/login', body)).status,
        (await two.post('/api/auth/login', body)).status,
        (await one.post('/api/auth/login', body)).status,
        (await two.post('/api/auth/login', body)).status,
      ];
      expect(statuses).toEqual([401, 401, 401, 429]);
    } finally {
      await limited.close();
    }
  });

  it('count each visitor by the IP the trusted proxy reports', async () => {
    const tryFrom = async (app: TestApi, ip: string) =>
      (
        await request(app.app)
          .post('/api/auth/login')
          .set('x-bb-client', 'web')
          .set('x-forwarded-for', ip)
          .send({ email: `ip-${ip.replace(/\./g, '-')}@example.com`, password: 'whatever-1' })
      ).status;
    const limits = { ...RELAXED_LIMITS, auth: { windowMs: 60_000, limit: 1 } };

    const behindProxy = await createTestApi({
      seed: false,
      rateLimits: limits,
      env: { TRUST_PROXY: '1' },
    });
    try {
      expect(await tryFrom(behindProxy, '1.1.1.1')).toBe(401);
      expect(await tryFrom(behindProxy, '1.1.1.1')).toBe(429);
      // A different shopper behind the same proxy has their own allowance.
      expect(await tryFrom(behindProxy, '2.2.2.2')).toBe(401);
    } finally {
      await behindProxy.close();
    }

    // Reached directly (no proxy): a forged X-Forwarded-For header changes nothing.
    const direct = await createTestApi({
      seed: false,
      rateLimits: limits,
      env: { TRUST_PROXY: '0' },
    });
    try {
      expect(await tryFrom(direct, '1.1.1.1')).toBe(401);
      expect(await tryFrom(direct, '9.9.9.9')).toBe(429);
    } finally {
      await direct.close();
    }
  });
});

describe('server-side page renders', () => {
  it('skip the public read limit only with the right internal secret', async () => {
    const secret = 'internal-render-secret-000000000000000';
    const limited = await createTestApi({
      rateLimits: { ...RELAXED_LIMITS, catalog: { windowMs: 60_000, limit: 2 } },
      env: { INTERNAL_API_SECRET: secret },
    });
    try {
      const get = (header?: string) => {
        const r = request(limited.app).get('/api/catalog/categories');
        return (header ? r.set('x-bb-internal', header) : r).then((res) => res.status);
      };
      const internal = [];
      for (let i = 0; i < 4; i++) internal.push(await get(secret));
      expect(internal).toEqual([200, 200, 200, 200]);

      expect(await get('wrong-secret')).toBe(200);
      expect(await get('wrong-secret')).toBe(200);
      expect(await get('wrong-secret')).toBe(429);
      expect(await get()).toBe(429);
    } finally {
      await limited.close();
    }
  });
});

// ---------- sprint 2 ----------

const tokenOf = (resetUrl: string | undefined) =>
  new URL(resetUrl ?? 'http://x').searchParams.get('token') ?? '';

describe('password reset links', () => {
  it('only the newest link works, and using it retires every other one', async () => {
    const { email } = await newCustomer();
    api.sent.length = 0;
    await client(api.app).post('/api/auth/forgot', { email });
    await client(api.app).post('/api/auth/forgot', { email });
    expect(api.sent).toHaveLength(2);
    const [older, newer] = api.sent.map((m) => tokenOf(m.resetUrl));

    const stale = await client(api.app).post('/api/auth/reset', {
      token: older,
      password: 'a-new-password-3',
    });
    expect(stale.status).toBe(400);
    expect(errorOf(stale).code).toBe('invalid_token');
    const ok = await client(api.app).post('/api/auth/reset', {
      token: newer,
      password: 'a-new-password-3',
    });
    expect(ok.status).toBe(200);
  });

  it('a password change from the account retires an outstanding link', async () => {
    const { c, email, password } = await newCustomer();
    api.sent.length = 0;
    await client(api.app).post('/api/auth/forgot', { email });
    const token = tokenOf(api.sent[0]?.resetUrl);
    const changed = await c.post('/api/me/password', {
      currentPassword: password,
      newPassword: 'changed-password-4',
    });
    expect(changed.status).toBe(200);
    const late = await client(api.app).post('/api/auth/reset', {
      token,
      password: 'attacker-password-5',
    });
    expect(late.status).toBe(400);
  });
});

describe('order links', () => {
  it('last a week, not three months', async () => {
    const { signOrderToken } = await import('../src/lib/order-token');
    const token = await signOrderToken(api.env, 'BB10001');
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as { iat: number; exp: number };
    expect(payload.exp - payload.iat).toBe(7 * 24 * 60 * 60);
  });
});

describe('admin sessions', () => {
  it('end a week after sign-in, however active the admin is', async () => {
    const c = client(api.app);
    const login = await c.post('/api/admin/auth/login', {
      email: TEST_OWNER.email,
      password: TEST_OWNER.password,
    });
    expect(login.status).toBe(200);
    const rt = cookiePair(login, 'bb_admin_rt');
    // Still inside the week: refresh works.
    expect((await replay('/api/admin/auth/refresh', rt)).status).toBe(200);

    const [owner] = await api.db.select().from(users).where(eq(users.email, TEST_OWNER.email));
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await api.db
      .update(sessions)
      .set({ createdAt: eightDaysAgo })
      .where(eq(sessions.userId, owner?.id ?? ''));
    // The agent holds the newest refresh cookie; past the week it no longer works.
    const late = await c.post('/api/admin/auth/refresh');
    expect(late.status).toBe(401);
    expect(errorOf(late).code).toBe('session_expired');
  });
});

describe('image links', () => {
  it('accept only the shop’s own Cloudinary account once its name is set', async () => {
    const { foreignCloudinaryUrl, isOwnImageUrl } = await import('../src/lib/media');
    const own = 'https://res.cloudinary.com/bb/image/upload/v1/blushandbae/products/a.jpg';
    const other = 'https://res.cloudinary.com/someone-else/image/upload/v1/a.jpg';
    expect(isOwnImageUrl(own, 'bb')).toBe(true);
    expect(isOwnImageUrl(other, 'bb')).toBe(false);
    expect(isOwnImageUrl('http://res.cloudinary.com/bb/a.jpg', 'bb')).toBe(false);
    expect(isOwnImageUrl('https://res.cloudinary.com.evil.test/bb/a.jpg', 'bb')).toBe(false);
    // Without a cloud name (local development) any Cloudinary account is accepted.
    expect(isOwnImageUrl(other, undefined)).toBe(true);

    const block = { hero: { image: own, tiles: [{ image: '/brand/a.png' }, { image: other }] } };
    expect(foreignCloudinaryUrl(block, 'bb')).toBe(other);
    expect(foreignCloudinaryUrl({ hero: { image: own } }, 'bb')).toBeNull();
  });

  it('refuse another account’s photos on a product', async () => {
    const withCloud = await createTestApi({ env: { CLOUDINARY_CLOUD_NAME: 'bb' } });
    try {
      const c = client(withCloud.app);
      await c.post('/api/admin/auth/login', {
        email: TEST_OWNER.email,
        password: TEST_OWNER.password,
      });
      const [hair] = await withCloud.db
        .select()
        .from(categories)
        .where(eq(categories.slug, 'hair'));
      const product = (images: string[]) => ({
        name: 'Pearl Clip',
        slug: `pearl-clip-${images.length}`,
        description: 'A pearl clip.',
        categoryId: hair?.id ?? '',
        tags: ['hair'],
        status: 'active',
        variants: [
          { name: 'ivory', sku: `HR-CLP-${images.length}`, price: 199_00, mrp: 249_00, stock: 3 },
        ],
        images,
      });
      const foreign = await c.post(
        '/api/admin/products',
        product(['https://res.cloudinary.com/someone-else/image/upload/v1/a.jpg']),
      );
      expect(foreign.status).toBe(400);
      expect(errorOf(foreign).fields).toHaveProperty('images');
      const own = await c.post(
        '/api/admin/products',
        product([
          'https://res.cloudinary.com/bb/image/upload/v1/a.jpg',
          'https://res.cloudinary.com/bb/image/upload/v1/b.jpg',
        ]),
      );
      expect(own.status).toBe(201);

      // Videos: the shop's own account, and a video link (not a photo).
      const withVideos = (videos: string[], n: number) => ({
        ...product([]),
        slug: `pearl-clip-video-${n}`,
        variants: [{ name: 'ivory', sku: `HR-VID-${n}`, price: 199_00, mrp: 249_00, stock: 3 }],
        videos,
      });
      const photoAsVideo = await c.post(
        '/api/admin/products',
        withVideos(['https://res.cloudinary.com/bb/image/upload/v1/a.jpg'], 1),
      );
      expect(photoAsVideo.status).toBe(400);
      const foreignVideo = await c.post(
        '/api/admin/products',
        withVideos(['https://res.cloudinary.com/someone-else/video/upload/v1/a.mp4'], 2),
      );
      expect(foreignVideo.status).toBe(400);
      expect(errorOf(foreignVideo).fields).toHaveProperty('videos');
      const video = 'https://res.cloudinary.com/bb/video/upload/v1/blushandbae/products/a.mp4';
      const ownVideo = await c.post('/api/admin/products', withVideos([video], 3));
      expect(ownVideo.status).toBe(201);
      expect((ownVideo.body as { product: { videos: string[] } }).product.videos).toEqual([video]);
    } finally {
      await withCloud.close();
    }
  });
});
