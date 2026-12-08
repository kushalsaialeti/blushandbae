/**
 * Website content (content studio): drafts never reach the shop, publishing shows on the shop
 * straight away, sections hide and reorder, policies publish, store facts appear, an older
 * revision comes back through the draft, and only admins with the content permission get in
 * (publishing needs content.publish). Runs in the serial project (it changes shop-wide content).
 */
import AxeBuilder from '@axe-core/playwright';
import { DEFAULT_CONTENT, newSection, type SiteContent } from '@bb/shared';
import {
  expect,
  request as pwRequest,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { E2E_OWNER, hook, WRITE } from './helpers';

test.describe.configure({ mode: 'serial' });

const TEAM_PASSWORD = 'team-member-password-1';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function ownerApi(baseURL: string | undefined): Promise<APIRequestContext> {
  const ctx = await pwRequest.newContext({ baseURL: baseURL ?? undefined });
  const res = await ctx.post('/api/admin/auth/login', { headers: WRITE, data: E2E_OWNER });
  expect(res.status()).toBe(200);
  return ctx;
}

async function signInAdmin(page: Page, email: string, password: string) {
  await page.goto('/admin/login');
  await page.getByLabel('email').fill(email);
  await page.getByLabel('password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'sign in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

async function saveBlock<K extends keyof SiteContent>(
  api: APIRequestContext,
  key: K,
  data: SiteContent[K],
) {
  const draftRev = async () =>
    (
      (await (await api.get('/api/admin/content')).json()) as {
        blocks: Record<string, { draftRev: number }>;
      }
    ).blocks[key]?.draftRev ?? 0;
  const saved = await api.put(`/api/admin/content/${key}/draft`, {
    headers: WRITE,
    data: { draftRev: await draftRev(), data },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  const res = await api.post(`/api/admin/content/${key}/publish`, {
    headers: WRITE,
    data: { draftRev: await draftRev(), idempotencyKey: randomUUID() },
  });
  expect(res.status(), await res.text()).toBe(200);
  // What the admin UI does after a save: refresh the shop's cached pages.
  const refresh = await api.post('/api/admin/storefront-refresh', {
    headers: WRITE,
    data: { areas: ['content'] },
  });
  expect(refresh.status()).toBe(200);
}

/** Reloads until the shop shows the change (the cache refresh is near-instant, not synchronous). */
async function eventually(page: Page, path: string, check: () => Promise<void>) {
  await expect(async () => {
    await page.goto(path);
    await check();
  }).toPass({ timeout: 15_000, intervals: [500, 1000, 2000] });
}

test.beforeAll(async ({ request }) => {
  await hook(request, '/content/reset');
});

test.afterAll(async ({ request }) => {
  await hook(request, '/content/reset');
});

const PUBLISHED = /Published as #\d+\. It’s live on the shop now\./;

/** The editor's publish button opens the checklist; publish from there, with an optional note. */
async function publishNow(page: Page, note?: string) {
  await page.getByRole('button', { name: 'publish', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'publish' });
  await expect(dialog.getByText('Every field fits the form')).toBeVisible();
  if (note) await dialog.locator('#publish-note').fill(note);
  await dialog.getByRole('button', { name: 'publish now' }).click();
  await expect(dialog).toHaveCount(0);
}

test('editing the hero in the admin shows on the home page once published', async ({
  page,
  browser,
  baseURL,
}) => {
  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  await page
    .getByRole('navigation', { name: 'Admin' })
    .getByRole('link', { name: 'website content' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'website content' })).toBeVisible();
  await page.getByRole('link', { name: /^home page/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'home page' })).toBeVisible();

  await page.getByRole('button', { name: 'Edit hero', exact: true }).click();
  const word = page.locator('#content-sections-0-props-script');
  await expect(word).toHaveValue('loves');
  await word.fill('adores');
  await page.locator('#content-sections-0-props-primary-label').fill('see what’s new');
  await expect(page.getByText('You have unsaved changes.')).toBeVisible();
  await publishNow(page);
  await expect(page.getByText(PUBLISHED)).toBeVisible();
  await expect(page.getByRole('button', { name: 'publish', exact: true })).toBeDisabled();

  const shopper = await browser.newContext({ baseURL: baseURL ?? undefined });
  const shop = await shopper.newPage();
  await eventually(shop, '/', async () => {
    await expect(shop.getByRole('heading', { level: 1 })).toContainText('adores');
  });
  await expect(shop.getByRole('link', { name: 'see what’s new' })).toBeVisible();
  await shopper.close();
});

test('a bad link is refused with a message on the field', async ({ page }) => {
  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/admin/content/home');
  await page.getByRole('button', { name: 'Edit hero', exact: true }).click();
  const href = page.locator('#content-sections-0-props-primary-href');
  await href.fill('javascript:alert(1)');
  // Another section is open when publishing: the builder goes back to the one with the problem.
  await page.getByRole('button', { name: /^Edit shop by category/ }).click();
  await expect(href).toHaveCount(0);
  await expect(page.getByText('needs a look')).toHaveCount(0);
  await page.getByRole('button', { name: 'publish', exact: true }).click();
  await expect(page.getByText('needs a look')).toBeVisible();
  await expect(page.getByText('A few fields need a look (marked below).')).toBeVisible();
  await expect(href).toBeFocused();
  await expect(href).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.getByText('Use a page path like /shop, or a full https:// link.'),
  ).toBeVisible();
});

test('the page builder adds, moves, limits to computers, undoes and publishes a section', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  await page.goto('/admin/content/home');
  await expect(page.getByRole('heading', { level: 1, name: 'home page' })).toBeVisible();

  await page.getByRole('button', { name: 'add a section' }).click();
  const dialog = page.getByRole('dialog', { name: 'add a section' });
  // The hero can be on a page only once.
  await expect(dialog.getByRole('button', { name: /^hero/ })).toBeDisabled();
  await dialog.getByRole('button', { name: /^product grid or carousel/ }).click();
  await expect(dialog).toHaveCount(0);

  const inspector = page.getByRole('region', { name: /^product grid or carousel/ });
  await inspector.getByLabel('script word', { exact: true }).fill('e2e picks');
  await expect(
    inspector.getByRole('heading', { name: 'product grid or carousel: picked e2e picks' }),
  ).toBeVisible();
  // A valid draft saves itself.
  await expect(page.getByText(/Draft saved automatically/)).toBeVisible({ timeout: 10_000 });

  await inspector.getByRole('combobox', { name: 'screens' }).click();
  await page.getByRole('option', { name: 'computers and tablets only' }).click();
  await page
    .getByRole('button', { name: 'Move product grid or carousel: picked e2e picks up' })
    .click();

  // Removing it, then undo brings it back.
  await inspector.getByRole('button', { name: 'remove' }).click();
  await expect(page.getByRole('button', { name: /^Edit product grid/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Edit product grid/ })).toBeVisible();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: /^Edit product grid/ }).click();
  const axe = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await publishNow(page);
  await expect(page.getByText(PUBLISHED)).toBeVisible();

  const shopper = await browser.newContext({ baseURL: baseURL ?? undefined });
  const shop = await shopper.newPage();
  await shop.setViewportSize({ width: 1280, height: 900 });
  await eventually(shop, '/', async () => {
    await expect(shop.getByRole('heading', { level: 2, name: 'picked e2e picks' })).toBeVisible();
  });
  // Placed before the last launch section, the sign-up.
  const order = await shop
    .locator('[data-section]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-section')));
  expect(order.slice(-2)).toEqual(['productGrid', 'newsletter']);
  // Computers only: not on a phone.
  await shop.setViewportSize({ width: 390, height: 844 });
  await expect(shop.getByRole('heading', { level: 2, name: 'picked e2e picks' })).toBeHidden();
  await shopper.close();
});

test('on a phone the builder shows the list, then one section’s form', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  await page.goto('/admin/content/home');
  const list = page.getByRole('list', { name: 'Home page sections in order' });
  await expect(list).toBeVisible();
  await page.getByRole('button', { name: 'Edit hero', exact: true }).click();
  await expect(list).toBeHidden();
  await expect(page.locator('#content-sections-0-props-script')).toBeVisible();
  await page.getByRole('button', { name: 'all sections' }).click();
  await expect(list).toBeVisible();
});

test('new sections show only what the owner wrote, and a countdown ends', async ({
  page,
  baseURL,
}) => {
  const owner = await ownerApi(baseURL);
  const home = structuredClone(DEFAULT_CONTENT.home);
  const later = new Date(Date.now() + 2 * 86_400_000).toISOString();
  home.sections.push(
    {
      ...newSection('faq', 'faq'),
      props: {
        eyebrow: '',
        heading: { before: 'e2e', script: 'answers', after: '' },
        items: [{ question: 'Do you gift wrap?', answer: 'E2E answer text.' }],
      },
    },
    {
      ...newSection('countdown', 'countdown'),
      props: { ...newSection('countdown', 'x').props, endsAt: later },
    },
    {
      ...newSection('countdown', 'countdown-2'),
      props: {
        ...newSection('countdown', 'x').props,
        heading: { before: 'e2e', script: 'over', after: '' },
        endsAt: '2020-01-01T00:00:00+05:30',
      },
    },
    newSection('trustBadges', 'trustBadges'),
  );
  await saveBlock(owner, 'home', home);

  await eventually(page, '/', async () => {
    await expect(page.getByRole('heading', { level: 2, name: 'e2e answers' })).toBeVisible();
  });
  await page.getByRole('button', { name: 'Do you gift wrap?' }).click();
  await expect(page.getByText('E2E answer text.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'ends soon' })).toBeVisible();
  await expect(page.locator('[data-section="countdown"]')).toContainText('days');
  // An ended countdown and empty trust badges show nothing.
  await expect(page.getByRole('heading', { name: 'e2e over' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Our promises' })).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const r = await new AxeBuilder({ page })
    .include('[data-section="faq"]')
    .include('[data-section="countdown"]')
    .withTags(TAGS)
    .analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
  await owner.dispose();
});

test('sections hide and the menu reorders', async ({ page, baseURL }) => {
  const owner = await ownerApi(baseURL);
  const home = structuredClone(DEFAULT_CONTENT.home);
  home.sections = home.sections.map((s) => (s.id === 'instagram' ? { ...s, visible: false } : s));
  await saveBlock(owner, 'home', home);
  const nav = structuredClone(DEFAULT_CONTENT.navigation);
  nav.main = [
    { label: 'gifts for her', href: '/gifting', accent: false },
    { label: 'shop', href: '/shop', accent: false },
  ];
  await saveBlock(owner, 'navigation', nav);

  await page.setViewportSize({ width: 1280, height: 900 });
  await eventually(page, '/', async () => {
    await expect(page.locator('#ig-title')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText([
      'gifts for her',
      'shop',
    ]);
  });
  // The other sections are still there.
  await expect(page.locator('#niches-title')).toBeVisible();
  await owner.dispose();
});

test('a policy appears once written and published, and the store facts show', async ({
  page,
  baseURL,
}) => {
  expect((await page.goto('/policies/returns'))?.status()).toBe(404);
  const owner = await ownerApi(baseURL);
  const pages = structuredClone(DEFAULT_CONTENT.pages);
  pages.policies.returns = {
    published: true,
    paragraphs: ['Return unused pieces within 7 days.', 'Refunds go back to the original payment.'],
  };
  await saveBlock(owner, 'pages', pages);
  await saveBlock(owner, 'store', {
    ...DEFAULT_CONTENT.store,
    storeAddress: '12 Rose Lane, Banjara Hills, Hyderabad',
    storeHours: '11 am – 9 pm',
    gstin: '36ABCDE1234F1Z5',
  });

  await eventually(page, '/policies/returns', async () => {
    await expect(page.getByText('Return unused pieces within 7 days.')).toBeVisible();
  });
  await page.goto('/');
  await expect(page.getByText('12 Rose Lane, Banjara Hills, Hyderabad').first()).toBeVisible();
  await page.goto('/contact');
  await expect(page.getByText('36ABCDE1234F1Z5')).toBeVisible();
  await expect(page.getByRole('link', { name: 'returns' }).first()).toBeVisible();
  await owner.dispose();
});

test('a saved draft stays off the shop until it is published, and can be discarded', async ({
  page,
  browser,
  baseURL,
}) => {
  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  await page.goto('/admin/content/announcements');
  await page.locator('#content-short').fill('draft-only line ♡');
  await page.getByRole('button', { name: 'save draft' }).click();
  await expect(page.getByText('Draft saved. The shop still shows the live version.')).toBeVisible();

  // Even after a storefront refresh, shoppers don't see the draft.
  const refresh = await page.request.post('/api/admin/storefront-refresh', {
    headers: WRITE,
    data: { areas: ['content'] },
  });
  expect(refresh.status()).toBe(200);
  const shopper = await browser.newContext({ baseURL: baseURL ?? undefined });
  const shop = await shopper.newPage();
  await shop.goto('/');
  expect(await shop.content()).not.toContain('draft-only line');
  expect(JSON.stringify(await (await shop.request.get('/api/content')).json())).not.toContain(
    'draft-only line',
  );
  await shopper.close();

  await page.goto('/admin/content');
  await expect(
    page.getByRole('link', { name: /announcement bar/ }).getByText('unpublished changes'),
  ).toBeVisible();
  await page.goto('/admin/content/announcements');
  await page.getByRole('button', { name: 'discard draft' }).click();
  await page
    .getByRole('dialog', { name: 'discard the draft?' })
    .getByRole('button', { name: 'discard draft' })
    .click();
  await expect(
    page.getByText('Draft discarded. The editor shows what’s on the shop.'),
  ).toBeVisible();
  await expect(page.locator('#content-short')).not.toHaveValue('draft-only line ♡');
});

test('an older revision comes back through the draft', async ({ page }) => {
  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  await page.goto('/admin/content/seo');
  await page.locator('#content-title').fill('blush & bae · gifts for her');
  await publishNow(page);
  await expect(page.getByText(PUBLISHED)).toBeVisible();
  await page.locator('#content-title').fill('a title we regret');
  await publishNow(page, 'trying a new title');
  await expect(page.getByText(PUBLISHED)).toBeVisible();

  await page.getByRole('button', { name: 'history' }).click();
  const dialog = page.getByRole('dialog', { name: 'history' });
  await expect(dialog.getByText('on the shop now')).toBeVisible();
  await expect(dialog.getByText(/trying a new title/)).toBeVisible();
  await dialog.getByRole('button', { name: 'restore to draft #1' }).click();
  await expect(
    page.getByText('Copied into your draft. Publish to put it on the shop.'),
  ).toBeVisible();
  await expect(page.locator('#content-title')).toHaveValue('blush & bae · gifts for her');
  // Restoring isn't publishing: the shop keeps the current title until it's published.
  await expect(async () => {
    await page.goto('/');
    await expect(page).toHaveTitle('a title we regret');
  }).toPass({ timeout: 15_000 });

  await page.goto('/admin/content/seo');
  await publishNow(page);
  await expect(page.getByText(PUBLISHED)).toBeVisible();
  await eventually(page, '/', async () => {
    await expect(page).toHaveTitle('blush & bae · gifts for her');
  });
});

test('only admins with the content permission can edit the website', async ({
  browser,
  baseURL,
}) => {
  const owner = await ownerApi(baseURL);
  const team = (await (await owner.get('/api/admin/team')).json()) as {
    admins: { id: string; status: string }[];
  };
  for (const a of team.admins.filter((x) => x.status === 'active')) {
    await owner.delete(`/api/admin/team/${a.id}`, { headers: WRITE });
  }
  const stamp = Date.now().toString(36);
  const editorEmail = `content-${stamp}@example.com`;
  const ordersEmail = `orders-${stamp}@example.com`;
  for (const [email, permissions] of [
    [editorEmail, ['content']],
    [ordersEmail, ['orders']],
  ] as const) {
    const res = await owner.post('/api/admin/team', {
      headers: WRITE,
      data: { name: 'team member', email, password: TEAM_PASSWORD, permissions },
    });
    expect(res.status()).toBe(201);
  }
  await owner.dispose();

  const editorCtx = await browser.newContext({ baseURL: baseURL ?? undefined });
  const editor = await editorCtx.newPage();
  await signInAdmin(editor, editorEmail, TEAM_PASSWORD);
  const nav = editor.getByRole('navigation', { name: 'Admin' });
  await expect(nav.getByRole('link', { name: 'website content' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'products' })).toHaveCount(0);
  await editor.goto('/admin/content/store');
  await expect(editor.getByRole('heading', { level: 1, name: 'store info & legal' })).toBeVisible();
  // A content editor drafts; publishing is for someone with content.publish.
  await expect(editor.getByRole('button', { name: 'publish', exact: true })).toHaveCount(0);
  await editor.locator('#content-gstin').fill('not-a-gstin');
  await editor.getByRole('button', { name: 'save draft' }).click();
  await expect(editor.getByText('A GSTIN is 15 letters and digits.')).toBeVisible();
  await editor.locator('#content-gstin').fill('');
  await editor.getByRole('button', { name: 'save draft' }).click();
  await expect(
    editor.getByText('Draft saved. The shop still shows the live version.'),
  ).toBeVisible();
  expect(
    (
      await editor.request.post('/api/admin/content/store/publish', {
        headers: WRITE,
        data: { draftRev: 1, idempotencyKey: randomUUID() },
      })
    ).status(),
  ).toBe(403);
  await editorCtx.close();

  const ordersCtx = await browser.newContext({ baseURL: baseURL ?? undefined });
  const orders = await ordersCtx.newPage();
  await signInAdmin(orders, ordersEmail, TEAM_PASSWORD);
  await expect(
    orders
      .getByRole('navigation', { name: 'Admin' })
      .getByRole('link', { name: 'website content' }),
  ).toHaveCount(0);
  await orders.goto('/admin/content/home');
  await expect(orders.getByRole('heading', { name: 'no access' })).toBeVisible();
  expect((await orders.request.get('/api/admin/content')).status()).toBe(403);
  // The cache refresh is for signed-in admins only.
  const anon = await pwRequest.newContext({ baseURL: baseURL ?? undefined });
  expect(
    (
      await anon.post('/api/admin/storefront-refresh', {
        headers: WRITE,
        data: { areas: ['content'] },
      })
    ).status(),
  ).toBe(401);
  await anon.dispose();
  await ordersCtx.close();
});

test('a content editor asks for a review; the owner checks the changes and schedules it', async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  const owner = await ownerApi(baseURL);
  const team = (await (await owner.get('/api/admin/team')).json()) as {
    admins: { id: string; status: string }[];
  };
  for (const a of team.admins.filter((x) => x.status === 'active')) {
    await owner.delete(`/api/admin/team/${a.id}`, { headers: WRITE });
  }
  const makerEmail = `maker-${Date.now().toString(36)}@example.com`;
  const created = await owner.post('/api/admin/team', {
    headers: WRITE,
    data: {
      name: 'content editor',
      email: makerEmail,
      password: TEAM_PASSWORD,
      permissions: ['content'],
    },
  });
  expect(created.status()).toBe(201);
  await owner.dispose();

  // The editor drafts a new announcement line and asks for a review.
  const makerCtx = await browser.newContext({ baseURL: baseURL ?? undefined });
  const maker = await makerCtx.newPage();
  await signInAdmin(maker, makerEmail, TEAM_PASSWORD);
  await maker.goto('/admin/content/announcements');
  await maker.locator('#content-short').fill('the winter edit lands soon ♡');
  await maker.getByRole('button', { name: 'save draft' }).click();
  await expect(
    maker.getByText('Draft saved. The shop still shows the live version.'),
  ).toBeVisible();
  await maker.getByRole('button', { name: 'ask for a review' }).click();
  const ask = maker.getByRole('dialog', { name: 'ask for a review' });
  await ask.getByLabel('note for the reviewer (optional)').fill('for the winter launch');
  await ask.getByRole('button', { name: 'send for review' }).click();
  await expect(maker.getByText(/Sent for review\./)).toBeVisible();
  await expect(maker.getByText(`${makerEmail} asked for a review`)).toBeVisible();
  await expect(maker.getByRole('button', { name: 'ask for a review' })).toHaveCount(0);
  await makerCtx.close();

  // The owner sees it waiting, checks what changes, and schedules it.
  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  await page.goto('/admin/content');
  await expect(
    page.getByRole('link', { name: /announcement bar/ }).getByText('waiting for review'),
  ).toBeVisible();
  await page.goto('/admin/content/announcements');
  await expect(page.getByText('“for the winter launch”')).toBeVisible();
  await page.getByRole('button', { name: 'publish', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'publish' });
  await expect(dialog.getByText('There’s something new to publish')).toBeVisible();
  await expect(dialog.getByText('the winter edit lands soon ♡')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const axe = await new AxeBuilder({ page }).withTags(TAGS).include('[role="dialog"]').analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await dialog.getByText('at a time I pick').click();
  await expect(dialog.getByRole('radio', { name: 'at a time I pick' })).toBeChecked();
  await expect(dialog.getByLabel('date and time (India time)')).toBeVisible();
  await dialog.getByRole('button', { name: 'schedule publish' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/^Scheduled for .+ IST\./)).toBeVisible();
  const panel = page.getByRole('region', { name: 'scheduled publishes' });
  await expect(panel.getByText('waiting')).toBeVisible();
  // Scheduling it answered the review request.
  await expect(page.getByText(`${makerEmail} asked for a review`)).toHaveCount(0);

  // Not on the shop before its time.
  const shopper = await browser.newContext({ baseURL: baseURL ?? undefined });
  const shop = await shopper.newPage();
  await shop.goto('/');
  expect(await shop.content()).not.toContain('the winter edit lands soon');

  // Its time comes (the hook makes it due and runs the sweep): the shop shows it.
  await hook(request, '/content/run-schedules');
  await eventually(shop, '/', async () => {
    await expect(shop.getByText('the winter edit lands soon ♡').first()).toBeAttached();
  });
  await shopper.close();

  await page.reload();
  await expect(page.getByRole('region', { name: 'scheduled publishes' })).toHaveCount(0);
  await page.getByRole('button', { name: 'history' }).click();
  const history = page.getByRole('dialog', { name: 'history' });
  await expect(history.getByText(/· scheduled/).first()).toBeVisible();
  await history
    .getByRole('button', { name: /^what changed in #/ })
    .first()
    .click();
  await expect(history.getByText('the winter edit lands soon ♡')).toBeVisible();
});

test('the content screens have no WCAG 2.2 AA violations', async ({ page }) => {
  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  for (const path of ['/admin/content', '/admin/content/home', '/admin/content/navigation']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(
      r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
    ).toEqual([]);
  }
});
