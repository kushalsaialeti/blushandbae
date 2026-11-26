/**
 * Website content (CMS): defaults, validation, permissions, versions and restore.
 */
import { DEFAULT_CONTENT, type ContentVersion, type SiteContent } from '@bb/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, createTestApi, TEST_OWNER, type TestApi } from './helpers';

let api: TestApi;
let owner: ReturnType<typeof client>;
beforeAll(async () => {
  api = await createTestApi();
  owner = client(api.app);
  const res = await owner.post('/api/admin/auth/login', {
    email: TEST_OWNER.email,
    password: TEST_OWNER.password,
  });
  expect(res.status).toBe(200);
});
afterAll(async () => {
  await api.close();
});

const put = (c: ReturnType<typeof client>, url: string, body: unknown) =>
  c.agent
    .put(url)
    .set('x-bb-client', 'web')
    .send(body as object);

let seq = 0;
async function teamMember(permissions: string[]) {
  seq += 1;
  const email = `content-${String(seq)}@example.com`;
  const created = await owner.post('/api/admin/team', {
    name: 'content editor',
    email,
    password: 'team-password-12',
    permissions,
  });
  expect(created.status).toBe(201);
  const c = client(api.app);
  const login = await c.post('/api/admin/auth/login', { email, password: 'team-password-12' });
  expect(login.status).toBe(200);
  return c;
}

const publicContent = async () =>
  ((await request(api.app).get('/api/content')).body as { content: SiteContent }).content;

describe('website content', () => {
  it('serves the launch defaults before anything is saved', async () => {
    const res = await request(api.app).get('/api/content');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toMatch(/^public/);
    expect((res.body as { content: SiteContent }).content).toEqual(DEFAULT_CONTENT);
  });

  it('saves a block, shows it publicly at once and records it in the audit log', async () => {
    const home = structuredClone(DEFAULT_CONTENT.home);
    home.hero.lineOne = 'all the';
    home.hero.script = 'pretty';
    home.sections = home.sections.map((s) => (s.id === 'instagram' ? { ...s, visible: false } : s));
    const res = await put(owner, '/api/admin/content/home', home);
    expect(res.status).toBe(200);
    const live = await publicContent();
    expect(live.home.hero.script).toBe('pretty');
    expect(live.home.sections.find((s) => s.id === 'instagram')?.visible).toBe(false);
    // Other blocks are untouched.
    expect(live.navigation).toEqual(DEFAULT_CONTENT.navigation);

    const audit = await owner.get('/api/admin/audit?limit=5');
    const entry = (audit.body as { items: { action: string; entityId: string; data: unknown }[] })
      .items[0];
    expect(entry).toMatchObject({ action: 'content.update', entityId: 'home' });
    expect(entry?.data).toEqual({ changed: ['hero', 'sections'] });
  });

  it('refuses invalid content with per-field messages', async () => {
    const home = structuredClone(DEFAULT_CONTENT.home);
    home.hero.primary.href = 'javascript:alert(1)';
    home.hero.image = 'https://evil.example.com/x.png';
    home.sections = home.sections.slice(1);
    const res = await put(owner, '/api/admin/content/home', home);
    expect(res.status).toBe(400);
    const fields = (res.body as { error: { fields: Record<string, string[]> } }).error.fields;
    expect(Object.keys(fields)).toEqual(
      expect.arrayContaining(['hero.primary.href', 'hero.image', 'sections']),
    );

    const store = { ...DEFAULT_CONTENT.store, gstin: 'not-a-gstin', whatsappNumber: '98 765' };
    const bad = await put(owner, '/api/admin/content/store', store);
    expect(bad.status).toBe(400);
    expect(Object.keys((bad.body as { error: { fields: object } }).error.fields)).toEqual(
      expect.arrayContaining(['gstin', 'whatsappNumber']),
    );
    expect((await put(owner, '/api/admin/content/nope', {})).status).toBe(404);
  });

  it('stores empty facts as null so the shop hides them', async () => {
    const res = await put(owner, '/api/admin/content/store', {
      ...DEFAULT_CONTENT.store,
      supportEmail: '  ',
      storeAddress: '12 Rose Lane, Hyderabad',
    });
    expect(res.status).toBe(200);
    const store = (res.body as { content: SiteContent['store'] }).content;
    expect(store.supportEmail).toBeNull();
    expect(store.storeAddress).toBe('12 Rose Lane, Hyderabad');
  });

  it('keeps versions and puts an older one back', async () => {
    await put(owner, '/api/admin/content/seo', { ...DEFAULT_CONTENT.seo, title: 'first title' });
    await put(owner, '/api/admin/content/seo', { ...DEFAULT_CONTENT.seo, title: 'second title' });
    const list = await owner.get('/api/admin/content/seo/versions');
    const versions = (list.body as { versions: ContentVersion[] }).versions;
    expect(versions).toHaveLength(2);
    expect(versions[0]?.actorEmail).toBe(TEST_OWNER.email);

    const older = versions[1]?.id ?? '';
    const restored = await owner.post(`/api/admin/content/seo/versions/${older}/restore`);
    expect(restored.status).toBe(200);
    expect((await publicContent()).seo.title).toBe('first title');
    // The restore is itself a new version.
    const after = await owner.get('/api/admin/content/seo/versions');
    expect((after.body as { versions: ContentVersion[] }).versions).toHaveLength(3);

    const missing = await owner.post(
      '/api/admin/content/seo/versions/00000000-0000-4000-8000-000000000000/restore',
    );
    expect(missing.status).toBe(404);
  });

  it('keeps only the newest 20 versions', async () => {
    for (let i = 0; i < 23; i++) {
      await put(owner, '/api/admin/content/announcements', {
        ...DEFAULT_CONTENT.announcements,
        short: `line ${String(i)}`,
      });
    }
    const list = await owner.get('/api/admin/content/announcements/versions');
    expect((list.body as { versions: ContentVersion[] }).versions).toHaveLength(20);
  });

  it('needs the content permission, and the CSRF header on writes', async () => {
    const ordersOnly = await teamMember(['orders']);
    expect((await ordersOnly.get('/api/admin/content')).status).toBe(403);
    expect((await put(ordersOnly, '/api/admin/content/seo', DEFAULT_CONTENT.seo)).status).toBe(403);

    const editor = await teamMember(['content']);
    const all = await editor.get('/api/admin/content');
    expect(all.status).toBe(200);
    expect(Object.keys((all.body as { content: object }).content)).toContain('navigation');
    expect((await put(editor, '/api/admin/content/seo', DEFAULT_CONTENT.seo)).status).toBe(200);
    // Content editors can't touch products.
    expect((await editor.get('/api/admin/products')).status).toBe(403);

    const noHeader = await editor.agent.put('/api/admin/content/seo').send(DEFAULT_CONTENT.seo);
    expect(noHeader.status).toBe(403);
    expect((await request(api.app).get('/api/admin/content')).status).toBe(401);
  });

  it('saves a product’s search title and its ready-bundle details', async () => {
    const list = await owner.get('/api/admin/products?q=hamper&limit=1');
    const first = (list.body as { items: { id: string }[] }).items[0];
    expect(first).toBeDefined();
    const id = first?.id ?? '';
    const current = (await owner.get(`/api/admin/products/${id}`)).body as {
      product: Record<string, unknown>;
    };
    const res = await put(owner, `/api/admin/products/${id}`, {
      ...current.product,
      seoTitle: 'Teddy hamper for her',
      seoDescription: '',
      bundle: { occasions: ['birthday', 'just because'], inside: 'a teddy, chocolates and a card' },
    });
    expect(res.status).toBe(200);
    const saved = (await owner.get(`/api/admin/products/${id}`)).body as {
      product: { seoTitle: string | null; seoDescription: string | null; bundle: unknown };
    };
    expect(saved.product).toMatchObject({
      seoTitle: 'Teddy hamper for her',
      seoDescription: null,
      bundle: { occasions: ['birthday', 'just because'], inside: 'a teddy, chocolates and a card' },
    });
  });
});
