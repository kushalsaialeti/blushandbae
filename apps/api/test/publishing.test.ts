/**
 * Content studio Phase 7: review requests (maker-checker), the publish checklist, scheduled
 * publishes (read-time window, the sweep, cancel, skip, failure), the storefront refresh status
 * with retry, and the signed internal endpoint the cron wake-up calls.
 */
import { randomUUID } from 'node:crypto';
import {
  DEFAULT_CONTENT,
  newSection,
  type AdminContentBlock,
  type AdminContentBlocks,
  type AdminDashboard,
  type ContentKey,
  type ContentPreflight,
  type ContentRevisionSummary,
  type ContentSchedule,
  type SiteContent,
} from '@bb/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cmsSchedules } from '../src/db/schema';
import { createStorefrontRefresher, type RefreshOutcome } from '../src/services/storefront-refresh';
import { client, createTestApi, errorOf, TEST_OWNER, type TestApi } from './helpers';

const SECRET = 'internal-secret-for-tests-000000000000000';
const START = new Date('2026-12-08T06:00:00Z');
const MINUTE = 60_000;

let clock = START;
const tick = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};

/** The fake storefront: answers with `refreshOutcome`, and counts the calls. */
let refreshOutcome: RefreshOutcome = { ok: true };
let refreshCalls = 0;

let api: TestApi;
type Client = ReturnType<typeof client>;
let owner: Client;
let editor: Client;

beforeAll(async () => {
  api = await createTestApi({
    now: () => clock,
    env: { INTERNAL_API_SECRET: SECRET },
    storefront: {
      refreshContent: () => {
        refreshCalls += 1;
        return Promise.resolve(refreshOutcome);
      },
    },
  });
  owner = client(api.app);
  expect(
    (
      await owner.post('/api/admin/auth/login', {
        email: TEST_OWNER.email,
        password: TEST_OWNER.password,
      })
    ).status,
  ).toBe(200);
  // A content editor: saves drafts and asks for reviews, never publishes.
  const created = await owner.post('/api/admin/team', {
    name: 'content editor',
    email: 'maker@example.com',
    password: 'team-password-12',
    permissions: ['content'],
  });
  expect(created.status).toBe(201);
  editor = client(api.app);
  expect(
    (
      await editor.post('/api/admin/auth/login', {
        email: 'maker@example.com',
        password: 'team-password-12',
      })
    ).status,
  ).toBe(200);
});
afterAll(async () => {
  await api.close();
});
beforeEach(() => {
  refreshOutcome = { ok: true };
});

async function blockOf<K extends ContentKey>(c: Client, key: K): Promise<AdminContentBlock<K>> {
  const res = await c.get('/api/admin/content');
  expect(res.status).toBe(200);
  return (res.body as { blocks: AdminContentBlocks }).blocks[key];
}

async function saveDraft<K extends ContentKey>(c: Client, key: K, data: SiteContent[K]) {
  const { draftRev } = await blockOf(c, key);
  const res = await c.agent
    .put(`/api/admin/content/${key}/draft`)
    .set('x-bb-client', 'web')
    .send({ draftRev, data });
  expect(res.status).toBe(200);
  return (res.body as { block: AdminContentBlock<K> }).block;
}

async function publish(c: Client, key: ContentKey, idempotencyKey = randomUUID()) {
  const { draftRev } = await blockOf(c, key);
  return c.post(`/api/admin/content/${key}/publish`, { draftRev, summary: '', idempotencyKey });
}

async function schedule(c: Client, key: ContentKey, runAt: Date, idempotencyKey = randomUUID()) {
  const { draftRev } = await blockOf(c, key);
  return c.post(`/api/admin/content/${key}/schedule`, {
    draftRev,
    runAt: runAt.toISOString(),
    summary: 'for the sale',
    idempotencyKey,
  });
}

const del = (c: Client, url: string) => c.agent.delete(url).set('x-bb-client', 'web');

const publicContent = async () =>
  ((await request(api.app).get('/api/content')).body as { content: SiteContent }).content;

/** What the cron wake-up does. */
const runSchedules = () =>
  request(api.app)
    .post('/api/internal/run-schedules')
    .set('x-bb-client', 'web')
    .set('x-bb-internal', SECRET);

const seoTitle = (title: string): SiteContent['seo'] => ({ ...DEFAULT_CONTENT.seo, title });

describe('review requests', () => {
  it('lets an editor ask for a review, and a publisher send it back or publish it', async () => {
    await saveDraft(editor, 'announcements', {
      ...DEFAULT_CONTENT.announcements,
      short: 'free gift wrap this week',
    });
    // An editor can't publish, schedule or answer a review.
    expect(errorOf(await publish(editor, 'announcements')).code).toBe('needs_permission');
    expect(
      errorOf(await schedule(editor, 'announcements', new Date(clock.getTime() + 60 * MINUTE)))
        .code,
    ).toBe('needs_permission');

    let { draftRev } = await blockOf(editor, 'announcements');
    const submitted = await editor.post('/api/admin/content/announcements/submit', {
      draftRev,
      note: 'for the weekend',
    });
    expect(submitted.status).toBe(200);
    expect((submitted.body as { block: AdminContentBlock }).block.review).toMatchObject({
      state: 'in_review',
      by: 'maker@example.com',
      note: 'for the weekend',
    });
    const again = await editor.post('/api/admin/content/announcements/submit', { draftRev });
    expect(errorOf(again).code).toBe('already_in_review');
    expect(
      errorOf(
        await editor.post('/api/admin/content/announcements/request-changes', {
          draftRev,
          note: 'no',
        }),
      ).code,
    ).toBe('needs_permission');

    // The dashboard counts it for the publisher.
    const dash = (await owner.get('/api/admin/dashboard')).body as AdminDashboard;
    expect(dash.content?.find((b) => b.key === 'announcements')?.inReview).toBe(true);

    // Sending back needs a note.
    const noNote = await owner.post('/api/admin/content/announcements/request-changes', {
      draftRev,
      note: ' ',
    });
    expect(noNote.status).toBe(400);
    const sentBack = await owner.post('/api/admin/content/announcements/request-changes', {
      draftRev,
      note: 'shorter, please',
    });
    expect(sentBack.status).toBe(200);
    expect((sentBack.body as { block: AdminContentBlock }).block.review).toMatchObject({
      state: 'changes_requested',
      by: TEST_OWNER.email,
      note: 'shorter, please',
    });

    // The editor changes it and asks again; publishing it is the approval and closes the request.
    await saveDraft(editor, 'announcements', {
      ...DEFAULT_CONTENT.announcements,
      short: 'gift wrap on us',
    });
    ({ draftRev } = await blockOf(editor, 'announcements'));
    expect(
      (await editor.post('/api/admin/content/announcements/submit', { draftRev })).status,
    ).toBe(200);
    const published = await publish(owner, 'announcements');
    expect(published.status).toBe(200);
    expect((published.body as { block: AdminContentBlock }).block.review).toBeNull();
    expect((await publicContent()).announcements.short).toBe('gift wrap on us');

    const audit = (await owner.get('/api/admin/audit?limit=50')).body as {
      items: { action: string }[];
    };
    const actions = audit.items.map((e) => e.action);
    expect(actions).toEqual(
      expect.arrayContaining(['content.submit', 'content.request_changes', 'content.publish']),
    );
  });

  it('refuses a review of a draft the shop already shows, and can be withdrawn', async () => {
    const { draftRev } = await blockOf(editor, 'announcements');
    const nothing = await editor.post('/api/admin/content/announcements/submit', { draftRev });
    expect(errorOf(nothing).code).toBe('no_changes');

    await saveDraft(editor, 'gifting', {
      ...DEFAULT_CONTENT.gifting,
      studio: { ...DEFAULT_CONTENT.gifting.studio, eyebrow: 'gifts, sorted' },
    });
    const rev = (await blockOf(editor, 'gifting')).draftRev;
    expect((await editor.post('/api/admin/content/gifting/submit', { draftRev: rev })).status).toBe(
      200,
    );
    const withdrawn = await editor.post('/api/admin/content/gifting/withdraw', {});
    expect(withdrawn.status).toBe(200);
    expect((withdrawn.body as { block: AdminContentBlock }).block.review).toBeNull();
    expect(errorOf(await editor.post('/api/admin/content/gifting/withdraw', {})).code).toBe(
      'not_in_review',
    );
  });
});

describe('publish checklist', () => {
  it('lists the checks and every change before publishing', async () => {
    await saveDraft(owner, 'seo', seoTitle('blush & bae · new title'));
    const res = await owner.get('/api/admin/content/seo/preflight');
    expect(res.status).toBe(200);
    const pf = res.body as ContentPreflight;
    expect(pf.ready).toBe(true);
    expect(pf.checks.map((c) => [c.id, c.ok])).toEqual([
      ['valid', true],
      ['changes', true],
      ['images', true],
    ]);
    expect(pf.changes).toEqual([
      expect.objectContaining({ path: 'title', after: 'blush & bae · new title' }),
    ]);
    expect(pf.draftRev).toBe((await blockOf(owner, 'seo')).draftRev);
  });

  it('is not ready when there is nothing new', async () => {
    expect((await publish(owner, 'seo')).status).toBe(200);
    const pf = (await owner.get('/api/admin/content/seo/preflight')).body as ContentPreflight;
    expect(pf.ready).toBe(false);
    expect(pf.checks.find((c) => c.id === 'changes')?.ok).toBe(false);
    expect(pf.changes).toEqual([]);
  });

  it('warns about countdowns that have already ended', async () => {
    const home = (await blockOf(owner, 'home')).draft;
    const base = newSection('countdown', 'countdown-old');
    const ended = {
      ...base,
      props: { ...base.props, endsAt: new Date(clock.getTime() - MINUTE).toISOString() },
    };
    const saved = await owner.agent
      .put('/api/admin/content/home/draft')
      .set('x-bb-client', 'web')
      .send({
        draftRev: (await blockOf(owner, 'home')).draftRev,
        data: { sections: [...home.sections, ended] },
      });
    expect(saved.status).toBe(200);
    const pf = (await owner.get('/api/admin/content/home/preflight')).body as ContentPreflight;
    expect(pf.checks.find((c) => c.id === 'countdowns')).toMatchObject({
      level: 'warning',
      ok: false,
    });
    expect(pf.ready).toBe(true);
    // Back to the live home page for the tests below.
    const { draftRev } = await blockOf(owner, 'home');
    await owner.post('/api/admin/content/home/discard', { draftRev });
  });
});

describe('scheduled publishes', () => {
  it('goes live at its time: served when due, then made permanent by the sweep', async () => {
    await saveDraft(owner, 'seo', seoTitle('the december sale'));
    const at = new Date(clock.getTime() + 60 * MINUTE);
    const key = randomUUID();
    const res = await schedule(owner, 'seo', at, key);
    expect(res.status).toBe(201);
    const { schedule: s, block } = res.body as {
      schedule: ContentSchedule;
      block: AdminContentBlock<'seo'>;
    };
    expect(s).toMatchObject({
      status: 'pending',
      runAt: at.toISOString(),
      summary: 'for the sale',
    });
    expect(block.schedules.map((x) => x.id)).toEqual([s.id]);
    // A repeated request doesn't schedule twice.
    const replay = await schedule(owner, 'seo', at, key);
    expect(replay.status).toBe(200);
    expect((replay.body as { replayed: boolean }).replayed).toBe(true);
    expect((await blockOf(owner, 'seo')).schedules).toHaveLength(1);

    // Editing the draft afterwards doesn't change what goes live.
    await saveDraft(owner, 'seo', seoTitle('still thinking'));
    tick(30 * MINUTE);
    expect((await publicContent()).seo.title).toBe('blush & bae · new title');
    const early = (await runSchedules()).body as { published: unknown[] };
    expect(early.published).toEqual([]);

    // Due: the shop shows it at once (read-time window), before any sweep.
    tick(31 * MINUTE);
    expect((await publicContent()).seo.title).toBe('the december sale');

    refreshCalls = 0;
    const swept = await runSchedules();
    expect(swept.status).toBe(200);
    expect(swept.body).toMatchObject({ published: [{ key: 'seo' }], failed: 0 });
    expect(refreshCalls).toBe(1);

    const after = await blockOf(owner, 'seo');
    expect(after.live.title).toBe('the december sale');
    expect(after.draft.title).toBe('still thinking');
    expect(after.schedules).toEqual([]);
    expect(after.refresh?.state).toBe('done');
    const revisions = (await owner.get('/api/admin/content/seo/revisions')).body as {
      revisions: ContentRevisionSummary[];
    };
    expect(revisions.revisions[0]).toMatchObject({
      source: 'schedule',
      live: true,
      summary: 'for the sale',
      actorEmail: TEST_OWNER.email,
    });
    // Running again does nothing new.
    expect(((await runSchedules()).body as { published: unknown[] }).published).toEqual([]);
    const audit = (await owner.get('/api/admin/audit?limit=50')).body as {
      items: { action: string; entityId: string | null }[];
    };
    expect(audit.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: 'content.schedule', entityId: 'seo' }),
        expect.objectContaining({ action: 'content.schedule_run', entityId: 'seo' }),
      ]),
    );
  });

  it('refuses a time too soon or too far, and nothing new with nothing waiting', async () => {
    await saveDraft(owner, 'seo', seoTitle('another title'));
    const soon = await schedule(owner, 'seo', new Date(clock.getTime() + 10_000));
    expect(soon.status).toBe(400);
    expect(errorOf(soon).fields?.runAt).toBeDefined();
    const far = await schedule(owner, 'seo', new Date(clock.getTime() + 400 * 24 * 60 * MINUTE));
    expect(far.status).toBe(400);
    const { draftRev } = await blockOf(owner, 'seo');
    await owner.post('/api/admin/content/seo/discard', { draftRev });
    const same = await schedule(owner, 'seo', new Date(clock.getTime() + 60 * MINUTE));
    expect(errorOf(same).code).toBe('no_changes');
    // A stale draft revision is refused like every other write.
    const stale = await owner.post('/api/admin/content/seo/schedule', {
      draftRev: draftRev - 1,
      runAt: new Date(clock.getTime() + 60 * MINUTE).toISOString(),
      idempotencyKey: randomUUID(),
    });
    expect(errorOf(stale).code).toBe('stale_draft');
  });

  it('can be cancelled, and then never goes live', async () => {
    await saveDraft(owner, 'seo', seoTitle('cancelled idea'));
    const res = await schedule(owner, 'seo', new Date(clock.getTime() + 5 * MINUTE));
    const { schedule: s } = res.body as { schedule: ContentSchedule };
    expect(errorOf(await del(editor, `/api/admin/content/schedules/${s.id}`)).code).toBe(
      'needs_permission',
    );
    const cancelled = await del(owner, `/api/admin/content/schedules/${s.id}`);
    expect(cancelled.status).toBe(200);
    expect((cancelled.body as { block: AdminContentBlock }).block.schedules).toEqual([]);
    expect(errorOf(await del(owner, `/api/admin/content/schedules/${s.id}`)).code).toBe(
      'not_pending',
    );
    tick(10 * MINUTE);
    expect((await publicContent()).seo.title).toBe('the december sale');
    expect(((await runSchedules()).body as { published: unknown[] }).published).toEqual([]);
    const { draftRev } = await blockOf(owner, 'seo');
    await owner.post('/api/admin/content/seo/discard', { draftRev });
  });

  it('is skipped when a newer version was published after its time', async () => {
    await saveDraft(owner, 'seo', seoTitle('scheduled title'));
    expect((await schedule(owner, 'seo', new Date(clock.getTime() + 2 * MINUTE))).status).toBe(201);
    tick(3 * MINUTE);
    // Published by hand after the scheduled time, before any sweep ran: the later publish wins.
    await saveDraft(owner, 'seo', seoTitle('published by hand'));
    expect((await publish(owner, 'seo')).status).toBe(200);
    tick(11_000);
    expect((await publicContent()).seo.title).toBe('published by hand');
    expect((await runSchedules()).body).toMatchObject({ published: [], skipped: 1 });
    expect((await blockOf(owner, 'seo')).live.title).toBe('published by hand');
  });

  it('reports a schedule that can no longer be published', async () => {
    await saveDraft(owner, 'seo', seoTitle('will break'));
    const res = await schedule(owner, 'seo', new Date(clock.getTime() + 2 * MINUTE));
    const { schedule: s } = res.body as { schedule: ContentSchedule };
    // The shop changed shape since: the stored copy no longer fits.
    await api.db
      .update(cmsSchedules)
      .set({ data: { title: 42 } })
      .where(eq(cmsSchedules.id, s.id));
    tick(3 * MINUTE);
    // Not served while it's due, either.
    expect((await publicContent()).seo.title).toBe('published by hand');
    expect((await runSchedules()).body).toMatchObject({ published: [], failed: 1 });
    const block = await blockOf(owner, 'seo');
    expect(block.schedules).toEqual([
      expect.objectContaining({ id: s.id, status: 'failed', note: expect.stringMatching(/fit/) }),
    ]);
    const dash = (await owner.get('/api/admin/dashboard')).body as AdminDashboard;
    expect(dash.content?.find((b) => b.key === 'seo')?.scheduleFailed).toBe(true);
    // Publishing over it puts the failure behind you.
    await saveDraft(owner, 'seo', seoTitle('fixed by hand'));
    expect((await publish(owner, 'seo')).status).toBe(200);
    expect((await blockOf(owner, 'seo')).schedules).toEqual([]);
  });

  it('runs once even when two sweeps race', async () => {
    await saveDraft(owner, 'seo', seoTitle('raced'));
    expect((await schedule(owner, 'seo', new Date(clock.getTime() + 2 * MINUTE))).status).toBe(201);
    tick(3 * MINUTE);
    const before = (
      (await owner.get('/api/admin/content/seo/revisions')).body as {
        revisions: unknown[];
      }
    ).revisions.length;
    const [a, b] = await Promise.all([runSchedules(), runSchedules()]);
    const total =
      (a.body as { published: unknown[] }).published.length +
      (b.body as { published: unknown[] }).published.length;
    expect(total).toBe(1);
    const after = (
      (await owner.get('/api/admin/content/seo/revisions')).body as {
        revisions: unknown[];
      }
    ).revisions.length;
    expect(after).toBe(before + 1);
  });
});

describe('storefront refresh after publishing', () => {
  it('records a refresh that failed, and a retry that works', async () => {
    refreshOutcome = { ok: false, error: 'The shop couldn’t be reached.' };
    await saveDraft(owner, 'seo', seoTitle('refresh me'));
    const res = await publish(owner, 'seo');
    expect(res.status).toBe(200);
    const block = (res.body as { block: AdminContentBlock }).block;
    expect(block.refresh).toMatchObject({
      state: 'failed',
      error: 'The shop couldn’t be reached.',
    });
    const dash = (await owner.get('/api/admin/dashboard')).body as AdminDashboard;
    expect(dash.content?.find((b) => b.key === 'seo')?.refreshFailed).toBe(true);

    refreshOutcome = { ok: true };
    const retried = await editor.post('/api/admin/content/refresh-storefront', {});
    expect(retried.status).toBe(200);
    expect((retried.body as { blocks: AdminContentBlocks }).blocks.seo.refresh?.state).toBe('done');
  });

  it('is retried by the sweep until it works', async () => {
    refreshOutcome = { ok: false, error: 'down' };
    await saveDraft(owner, 'seo', seoTitle('refresh me later'));
    expect((await publish(owner, 'seo')).status).toBe(200);
    expect((await blockOf(owner, 'seo')).refresh?.state).toBe('failed');
    refreshOutcome = { ok: true };
    await runSchedules();
    expect((await blockOf(owner, 'seo')).refresh?.state).toBe('done');
  });
});

describe('internal endpoint', () => {
  it('answers 404 without the right secret', async () => {
    const none = await request(api.app)
      .post('/api/internal/run-schedules')
      .set('x-bb-client', 'web');
    expect(none.status).toBe(404);
    const wrong = await request(api.app)
      .post('/api/internal/run-schedules')
      .set('x-bb-client', 'web')
      .set('x-bb-internal', 'not-the-secret-not-the-secret-000000');
    expect(wrong.status).toBe(404);
  });

  it('is not there at all when no secret is configured', async () => {
    const bare = await createTestApi({ seed: false });
    try {
      const res = await request(bare.app)
        .post('/api/internal/run-schedules')
        .set('x-bb-client', 'web')
        .set('x-bb-internal', SECRET);
      expect(res.status).toBe(404);
    } finally {
      await bare.close();
    }
  });
});

describe('storefront refresher', () => {
  it('signs the request with the shared secret, and says why it failed', async () => {
    const seen: { url: string; init: RequestInit | undefined }[] = [];
    const ok: typeof fetch = (url, init) => {
      seen.push({ url: url instanceof Request ? url.url : url.toString(), init });
      return Promise.resolve(new Response('{}', { status: 200 }));
    };
    const env = { WEB_ORIGIN: 'https://shop.example', INTERNAL_API_SECRET: SECRET };
    expect(await createStorefrontRefresher(env, ok).refreshContent()).toEqual({ ok: true });
    expect(seen[0]?.url).toBe('https://shop.example/api/internal/storefront-refresh');
    expect(new Headers(seen[0]?.init?.headers).get('x-bb-internal')).toBe(SECRET);
    expect(seen[0]?.init?.body).toBe(JSON.stringify({ areas: ['content'] }));

    const down: typeof fetch = () => Promise.resolve(new Response('', { status: 502 }));
    expect(await createStorefrontRefresher(env, down).refreshContent()).toEqual({
      ok: false,
      error: 'The shop answered 502.',
    });
    const offline: typeof fetch = () => Promise.reject(new TypeError('fetch failed'));
    expect(await createStorefrontRefresher(env, offline).refreshContent()).toMatchObject({
      ok: false,
    });
    const unset = await createStorefrontRefresher(
      { WEB_ORIGIN: env.WEB_ORIGIN, INTERNAL_API_SECRET: undefined },
      ok,
    ).refreshContent();
    expect(unset).toMatchObject({ ok: false, error: expect.stringMatching(/INTERNAL_API_SECRET/) });
  });
});
