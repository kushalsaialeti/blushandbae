/**
 * Website content (content studio, Phase 2): defaults, drafts that never reach the shop,
 * publishing into immutable revisions, replayed and conflicting requests, discard, restore into
 * the draft, validation and permissions.
 */
import { randomUUID } from 'node:crypto';
import {
  DEFAULT_CONTENT,
  type AdminContentBlock,
  type AdminContentBlocks,
  type ContentKey,
  type ContentRevisionSummary,
  type SiteContent,
  newSection,
  type HomeContent,
} from '@bb/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, createTestApi, errorOf, TEST_OWNER, type TestApi } from './helpers';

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

type Client = ReturnType<typeof client>;

const put = (c: Client, url: string, body: unknown) =>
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

async function blockOf<K extends ContentKey>(c: Client, key: K): Promise<AdminContentBlock<K>> {
  const res = await c.get('/api/admin/content');
  expect(res.status).toBe(200);
  return (res.body as { blocks: AdminContentBlocks }).blocks[key];
}

/** Saves a draft from the current revision; returns the response. */
async function saveDraft<K extends ContentKey>(c: Client, key: K, data: unknown) {
  const { draftRev } = await blockOf(c, key);
  return put(c, `/api/admin/content/${key}/draft`, { draftRev, data });
}

async function publish(c: Client, key: ContentKey, summary = '', idempotencyKey = randomUUID()) {
  const { draftRev } = await blockOf(c, key);
  return c.post(`/api/admin/content/${key}/publish`, { draftRev, summary, idempotencyKey });
}

/** Draft + publish, as the editor's publish button does. */
async function saveAndPublish<K extends ContentKey>(c: Client, key: K, data: SiteContent[K]) {
  expect((await saveDraft(c, key, data)).status).toBe(200);
  const res = await publish(c, key);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res;
}

const auditItems = async () =>
  (
    (await owner.get('/api/admin/audit?limit=10')).body as {
      items: { action: string; entityId: string; data: unknown }[];
    }
  ).items;

/** The hero's props on a home page (throws if the page has no hero). */
function heroOf(home: HomeContent) {
  const s = home.sections.find((x) => x.type === 'hero');
  if (s?.type !== 'hero') throw new Error('no hero');
  return s.props;
}

describe('website content', () => {
  it('serves the launch defaults before anything is published', async () => {
    const res = await request(api.app).get('/api/content');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toMatch(/^public/);
    expect((res.body as { content: SiteContent }).content).toEqual(DEFAULT_CONTENT);
    const block = await blockOf(owner, 'home');
    expect(block).toMatchObject({
      draftRev: 0,
      hasUnpublishedChanges: false,
      draftSaved: null,
      published: null,
    });
    expect(block.draft).toEqual(DEFAULT_CONTENT.home);
  });

  it('saves a draft without changing the shop, then publishes it as revision 1', async () => {
    const home = structuredClone(DEFAULT_CONTENT.home);
    heroOf(home).lineOne = 'all the';
    heroOf(home).script = 'pretty';
    home.sections = home.sections.map((s) => (s.id === 'instagram' ? { ...s, visible: false } : s));
    const saved = await saveDraft(owner, 'home', home);
    expect(saved.status).toBe(200);
    const draft = (saved.body as { block: AdminContentBlock<'home'> }).block;
    expect(draft).toMatchObject({ draftRev: 1, hasUnpublishedChanges: true, published: null });
    expect(heroOf(draft.draft).script).toBe('pretty');

    // Nothing reaches the public API, not even in passing.
    const before = await request(api.app).get('/api/content');
    expect(JSON.stringify(before.body)).not.toContain('pretty');
    expect((await auditItems())[0]).toMatchObject({
      action: 'content.draft',
      entityId: 'home',
      data: { changed: ['sections'] },
    });

    const res = await publish(owner, 'home', 'new hero words');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ revision: 1, replayed: false });
    const live = await publicContent();
    expect(heroOf(live.home).script).toBe('pretty');
    expect(live.home.sections.find((s) => s.id === 'instagram')?.visible).toBe(false);
    expect(live.navigation).toEqual(DEFAULT_CONTENT.navigation);
    const block = await blockOf(owner, 'home');
    expect(block).toMatchObject({ hasUnpublishedChanges: false, published: { revision: 1 } });
    expect((await auditItems())[0]).toMatchObject({
      action: 'content.publish',
      entityId: 'home',
      data: { revision: 1, summary: 'new hero words', changed: ['sections'] },
    });
  });

  it('treats a repeated publish request as the same publish, and refuses an empty one', async () => {
    const seo = { ...DEFAULT_CONTENT.seo, title: 'replayed title' };
    expect((await saveDraft(owner, 'seo', seo)).status).toBe(200);
    const key = randomUUID();
    const first = await publish(owner, 'seo', '', key);
    const again = await publish(owner, 'seo', '', key);
    expect(first.status).toBe(200);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ revision: 1, replayed: true });
    const history = await owner.get('/api/admin/content/seo/revisions');
    expect((history.body as { revisions: unknown[] }).revisions).toHaveLength(1);
    // The same key can't publish a different block.
    expect(
      (await saveDraft(owner, 'announcements', { ...DEFAULT_CONTENT.announcements, short: 'x' }))
        .status,
    ).toBe(200);
    const elsewhere = await publish(owner, 'announcements', '', key);
    expect(elsewhere.status).toBe(409);

    const empty = await publish(owner, 'seo');
    expect(empty.status).toBe(409);
    expect(errorOf(empty).code).toBe('no_changes');
  });

  it('refuses a write based on an older draft instead of overwriting someone’s work', async () => {
    const { draftRev } = await blockOf(owner, 'gifting');
    const a = structuredClone(DEFAULT_CONTENT.gifting);
    a.studio.eyebrow = 'from tab a';
    const b = structuredClone(DEFAULT_CONTENT.gifting);
    b.studio.eyebrow = 'from tab b';
    expect(
      (await put(owner, '/api/admin/content/gifting/draft', { draftRev, data: a })).status,
    ).toBe(200);
    const late = await put(owner, '/api/admin/content/gifting/draft', { draftRev, data: b });
    expect(late.status).toBe(409);
    expect(errorOf(late).code).toBe('stale_draft');
    expect((await blockOf(owner, 'gifting')).draft.studio.eyebrow).toBe('from tab a');

    // Publishing an older draft revision is refused too.
    const seen = (await blockOf(owner, 'gifting')).draftRev;
    expect((await saveDraft(owner, 'gifting', b)).status).toBe(200);
    const stale = await owner.post('/api/admin/content/gifting/publish', {
      draftRev: seen,
      idempotencyKey: randomUUID(),
    });
    expect(stale.status).toBe(409);
    expect(errorOf(stale).code).toBe('stale_draft');
  });

  it('refuses invalid content with per-field messages', async () => {
    const home = structuredClone(DEFAULT_CONTENT.home);
    heroOf(home).primary.href = 'javascript:alert(1)';
    heroOf(home).image = 'https://evil.example.com/x.png';
    home.sections = [...home.sections, newSection('hero', 'hero-2')];
    const res = await saveDraft(owner, 'home', home);
    expect(res.status).toBe(400);
    const fields = (res.body as { error: { fields: Record<string, string[]> } }).error.fields;
    expect(Object.keys(fields)).toEqual(
      expect.arrayContaining([
        'sections.0.props.primary.href',
        'sections.0.props.image',
        `sections.${String(home.sections.length - 1)}`,
      ]),
    );

    const store = { ...DEFAULT_CONTENT.store, gstin: 'not-a-gstin', whatsappNumber: '98 765' };
    const bad = await saveDraft(owner, 'store', store);
    expect(bad.status).toBe(400);
    expect(Object.keys((bad.body as { error: { fields: object } }).error.fields)).toEqual(
      expect.arrayContaining(['gstin', 'whatsappNumber']),
    );
    expect(
      (await put(owner, '/api/admin/content/nope/draft', { draftRev: 0, data: {} })).status,
    ).toBe(404);
    expect(
      (await put(owner, '/api/admin/content/seo/draft', { draftRev: -1, data: {} })).status,
    ).toBe(400);
  });

  it('stores empty facts as null so the shop hides them', async () => {
    const res = await saveDraft(owner, 'store', {
      ...DEFAULT_CONTENT.store,
      supportEmail: '  ',
      storeAddress: '12 Rose Lane, Hyderabad',
    });
    expect(res.status).toBe(200);
    const store = (res.body as { block: AdminContentBlock<'store'> }).block.draft;
    expect(store.supportEmail).toBeNull();
    expect(store.storeAddress).toBe('12 Rose Lane, Hyderabad');
  });

  it('discards a draft back to the live content', async () => {
    const before = await blockOf(owner, 'store');
    expect(before.hasUnpublishedChanges).toBe(true);
    const res = await owner.post('/api/admin/content/store/discard', {
      draftRev: before.draftRev,
    });
    expect(res.status).toBe(200);
    const after = (res.body as { block: AdminContentBlock<'store'> }).block;
    expect(after.hasUnpublishedChanges).toBe(false);
    expect(after.draft).toEqual(after.live);
    expect(after.draftRev).toBe(before.draftRev + 1);
  });

  it('keeps every published revision and copies an older one into the draft', async () => {
    await saveAndPublish(owner, 'announcements', {
      ...DEFAULT_CONTENT.announcements,
      short: 'one',
    });
    await saveAndPublish(owner, 'announcements', {
      ...DEFAULT_CONTENT.announcements,
      short: 'two',
    });
    const list = await owner.get('/api/admin/content/announcements/revisions');
    const revisions = (list.body as { revisions: ContentRevisionSummary[] }).revisions;
    expect(revisions.map((r) => [r.number, r.live])).toEqual([
      [2, true],
      [1, false],
    ]);
    expect(revisions[0]).toMatchObject({ actorEmail: TEST_OWNER.email, source: 'publish' });

    const one = await owner.get('/api/admin/content/announcements/revisions/1');
    expect((one.body as { data: SiteContent['announcements'] }).data.short).toBe('one');

    const { draftRev } = await blockOf(owner, 'announcements');
    const restored = await owner.post('/api/admin/content/announcements/revisions/1/restore', {
      draftRev,
    });
    expect(restored.status).toBe(200);
    const block = (restored.body as { block: AdminContentBlock<'announcements'> }).block;
    expect(block.draft.short).toBe('one');
    expect(block.hasUnpublishedChanges).toBe(true);
    // Restoring isn't publishing: the shop still shows revision 2.
    expect((await publicContent()).announcements.short).toBe('two');

    await publish(owner, 'announcements', 'back to one');
    expect((await publicContent()).announcements.short).toBe('one');
    const after = await owner.get('/api/admin/content/announcements/revisions');
    expect(
      (after.body as { revisions: ContentRevisionSummary[] }).revisions.map((r) => r.number),
    ).toEqual([3, 2, 1]);

    expect((await owner.get('/api/admin/content/announcements/revisions/99')).status).toBe(404);
    const missing = await owner.post('/api/admin/content/announcements/revisions/99/restore', {
      draftRev: 0,
    });
    expect(missing.status).toBe(404);
  });

  it('lets content editors draft, and only publishers publish', async () => {
    const ordersOnly = await teamMember(['orders']);
    expect((await ordersOnly.get('/api/admin/content')).status).toBe(403);
    expect(
      (await put(ordersOnly, '/api/admin/content/seo/draft', { draftRev: 0, data: {} })).status,
    ).toBe(403);

    const editor = await teamMember(['content']);
    const seo = { ...DEFAULT_CONTENT.seo, title: 'an editor’s title' };
    expect((await saveDraft(editor, 'seo', seo)).status).toBe(200);
    const refused = await publish(editor, 'seo');
    expect(refused.status).toBe(403);
    expect(errorOf(refused).code).toBe('needs_permission');
    expect((await publicContent()).seo.title).not.toBe('an editor’s title');
    // Content editors can't touch products.
    expect((await editor.get('/api/admin/products')).status).toBe(403);

    const publisher = await teamMember(['content', 'content.publish']);
    expect((await publish(publisher, 'seo')).status).toBe(200);
    expect((await publicContent()).seo.title).toBe('an editor’s title');

    const noHeader = await editor.agent
      .put('/api/admin/content/seo/draft')
      .send({ draftRev: 0, data: DEFAULT_CONTENT.seo });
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
