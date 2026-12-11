/**
 * Content studio, Phase 1: the admin shell. Grouped desktop navigation, the phone tab bar and
 * "more" sheet, the Ctrl/⌘ K command palette, the dashboard's warnings, permission-aware product
 * screens, and no sideways scrolling on any admin page from 320 px to 1440 px. Runs in the serial
 * project (it changes the team).
 */
import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  request as pwRequest,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { E2E_OWNER, WRITE } from './helpers';

test.describe.configure({ mode: 'serial' });

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const PHONE = { width: 390, height: 844 };
const TEAM_PASSWORD = 'team-member-password-1';

async function ownerApi(baseURL: string | undefined): Promise<APIRequestContext> {
  const ctx = await pwRequest.newContext({ baseURL: baseURL ?? undefined });
  const res = await ctx.post('/api/admin/auth/login', { headers: WRITE, data: E2E_OWNER });
  expect(res.status()).toBe(200);
  return ctx;
}

async function clearTeam(baseURL: string | undefined) {
  const owner = await ownerApi(baseURL);
  const team = (await (await owner.get('/api/admin/team')).json()) as { admins: { id: string }[] };
  for (const a of team.admins) {
    await owner.delete(`/api/admin/team/${a.id}`, { headers: WRITE });
  }
  await owner.dispose();
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/admin/login');
  await page.getByLabel('email').fill(email);
  await page.getByLabel('password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'sign in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

async function noAxeViolations(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
  ).toEqual([]);
}

test.beforeAll(async ({ baseURL }) => {
  await clearTeam(baseURL);
});
test.afterAll(async ({ baseURL }) => {
  await clearTeam(baseURL);
});

test('desktop: grouped navigation, dashboard warnings and the command palette', async ({
  page,
}) => {
  await signIn(page, E2E_OWNER.email, E2E_OWNER.password);
  const nav = page.getByRole('navigation', { name: 'Admin' });
  for (const group of ['catalogue', 'content studio', 'marketing', 'administration']) {
    await expect(nav.getByRole('list', { name: group })).toBeVisible();
  }
  // The phone tab bar isn't shown on a desktop.
  await expect(page.getByRole('navigation', { name: 'Admin shortcuts' })).toHaveCount(0);

  // The demo catalogue has no photos, so the dashboard flags it and links to the filtered list.
  const warning = page.getByRole('link', { name: /products no photos/ });
  await expect(warning).toBeVisible();
  await warning.click();
  await expect(page).toHaveURL(/\/admin\/products\?attention=no-photos/);
  await expect(page.getByRole('table', { name: 'Products' })).toBeVisible();

  // Ctrl K → a page.
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'search the admin' });
  await expect(palette).toBeVisible();
  await palette.getByRole('combobox').fill('coupons');
  await expect(palette.getByRole('option', { name: /coupons/ }).first()).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/admin\/coupons$/);
  await expect(palette).toBeHidden();

  // …and a product by name.
  await page.getByRole('button', { name: /search/ }).click();
  await palette.getByRole('combobox').fill('mini rose');
  const product = palette.getByRole('option', { name: /Mini Rose Perfume/ });
  await expect(product).toBeVisible();
  await product.click();
  await expect(page).toHaveURL(/\/admin\/products\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: /edit: Mini Rose Perfume/ })).toBeVisible();

  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'needs attention' })).toBeVisible();
  await noAxeViolations(page);
});

test('phone: tab bar, "more" sheet and search', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await signIn(page, E2E_OWNER.email, E2E_OWNER.password);
  const tabs = page.getByRole('navigation', { name: 'Admin shortcuts' });
  await expect(tabs).toBeVisible();
  await expect(tabs.getByRole('link')).toHaveText(['home', 'orders', 'catalogue', 'studio']);
  await expect(tabs.getByRole('link', { name: 'home' })).toHaveAttribute('aria-current', 'page');

  await tabs.getByRole('link', { name: 'catalogue' }).click();
  await expect(page).toHaveURL(/\/admin\/products$/);
  await expect(tabs.getByRole('link', { name: 'catalogue' })).toHaveAttribute(
    'aria-current',
    'page',
  );

  await tabs.getByRole('button', { name: 'more' }).click();
  const sheet = page.getByRole('dialog', { name: 'menu' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('link', { name: 'sign-in & checkout' }).click();
  await expect(page).toHaveURL(/\/admin\/settings$/);
  await expect(sheet).toBeHidden();

  await page.getByRole('button', { name: 'Search the admin' }).click();
  await expect(page.getByRole('dialog', { name: 'search the admin' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.goto('/admin');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await noAxeViolations(page);
});

test('a catalogue editor drafts products but cannot publish or remove them', async ({
  browser,
  baseURL,
}) => {
  const owner = await ownerApi(baseURL);
  const email = `editor-${Date.now().toString(36)}@example.com`;
  const created = await owner.post('/api/admin/team', {
    headers: WRITE,
    data: { name: 'catalogue editor', email, password: TEAM_PASSWORD, permissions: ['products'] },
  });
  expect(created.status()).toBe(201);
  await owner.dispose();

  const ctx = await browser.newContext({ baseURL: baseURL ?? undefined, viewport: PHONE });
  const page = await ctx.newPage();
  await signIn(page, email, TEAM_PASSWORD);
  const tabs = page.getByRole('navigation', { name: 'Admin shortcuts' });
  // Catalogue editors also use the media library (in the studio group).
  await expect(tabs.getByRole('link')).toHaveText(['home', 'catalogue', 'studio']);

  await tabs.getByRole('link', { name: 'catalogue' }).click();
  // Phones get product cards instead of the table.
  await expect(page.getByRole('list', { name: 'Products' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^remove / })).toHaveCount(0);

  await page.goto('/admin/products/new');
  await page.getByRole('combobox', { name: 'status' }).click();
  await expect(page.getByRole('option', { name: 'active (ask the owner)' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await page.keyboard.press('Escape');

  // Reviews are a separate permission now.
  await page.goto('/admin/reviews');
  await expect(page.getByRole('heading', { name: 'no access' })).toBeVisible();
  expect((await page.request.get('/api/admin/reviews')).status()).toBe(403);
  await ctx.close();
});

const PAGES = [
  '/admin',
  '/admin/orders',
  '/admin/customers',
  '/admin/products',
  '/admin/products/new',
  '/admin/categories',
  '/admin/collections',
  '/admin/gift-boxes',
  '/admin/reviews',
  '/admin/content',
  '/admin/content/home',
  '/admin/media',
  '/admin/coupons',
  '/admin/settings',
  '/admin/team',
  '/admin/audit',
];

test('no admin page scrolls sideways, from 320 px phones to desktops', async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, E2E_OWNER.email, E2E_OWNER.password);
  const overflowing: string[] = [];
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      // Let client data (tables, editors) render before measuring.
      await expect(page.getByRole('status').filter({ hasText: /^Loading$/ })).toHaveCount(0);
      const extra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (extra > 0) overflowing.push(`${path} @ ${String(width)}px: +${String(extra)}px`);
    }
  }
  expect(overflowing).toEqual([]);
});
