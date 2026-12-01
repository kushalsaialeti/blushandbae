/**
 * Website content (CMS): edits in the admin show on the shop straight away, sections hide and
 * reorder, policies publish, store facts appear, versions restore, and only admins with the
 * content permission get in. Runs in the serial project (it changes shop-wide content).
 */
import AxeBuilder from '@axe-core/playwright';
import { DEFAULT_CONTENT, type SiteContent } from '@bb/shared';
import {
  expect,
  request as pwRequest,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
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
  const res = await api.put(`/api/admin/content/${key}`, { headers: WRITE, data });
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

test('editing the hero in the admin shows on the home page at once', async ({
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

  const word = page.locator('#content-hero-script');
  await expect(word).toHaveValue('loves');
  await word.fill('adores');
  await page.locator('#content-hero-primary-label').fill('see what’s new');
  await expect(page.getByText('You have unsaved changes.')).toBeVisible();
  await page.getByRole('button', { name: 'save', exact: true }).click();
  await expect(page.getByText('Saved. It’s live on the shop now.')).toBeVisible();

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
  await page.goto('/admin/content/home');
  const href = page.locator('#content-hero-primary-href');
  await href.fill('javascript:alert(1)');
  await page.getByRole('button', { name: 'save', exact: true }).click();
  await expect(page.getByText('A few fields need a look (marked below).')).toBeVisible();
  await expect(href).toBeFocused();
  await expect(href).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.getByText('Use a page path like /shop, or a full https:// link.'),
  ).toBeVisible();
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

test('an older version can be put back', async ({ page }) => {
  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  await page.goto('/admin/content/seo');
  await page.locator('#content-title').fill('blush & bae · gifts for her');
  await page.getByRole('button', { name: 'save', exact: true }).click();
  await expect(page.getByText('Saved. It’s live on the shop now.')).toBeVisible();
  await page.locator('#content-title').fill('a title we regret');
  await page.getByRole('button', { name: 'save', exact: true }).click();
  await expect(page.getByText('Saved. It’s live on the shop now.')).toBeVisible();

  await page.getByRole('button', { name: 'history' }).click();
  const dialog = page.getByRole('dialog', { name: 'saved versions' });
  await expect(dialog.getByText('live now')).toBeVisible();
  await dialog.getByRole('button', { name: 'restore' }).first().click();
  await expect(page.getByText('Restored. That version is live on the shop now.')).toBeVisible();
  await expect(page.locator('#content-title')).toHaveValue('blush & bae · gifts for her');

  // The home page uses the site title as written.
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
  await editor.locator('#content-gstin').fill('not-a-gstin');
  await editor.getByRole('button', { name: 'save', exact: true }).click();
  await expect(editor.getByText('A GSTIN is 15 letters and digits.')).toBeVisible();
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
