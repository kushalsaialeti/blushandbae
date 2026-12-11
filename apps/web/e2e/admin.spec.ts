/**
 * Phase 7: the admin panel. Section 13 checklist: the super admin creates 3 admins and the 4th is
 * refused · an orders-only admin gets 403 on products and settings · turning COD off shows at
 * checkout within 10 s · shipping needs an AWB. Runs in the serial project (it changes the team
 * and store-wide settings).
 */
import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  request as pwRequest,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import {
  addToBag,
  E2E_OWNER,
  fillCheckout,
  hook,
  placeOrder,
  randomPhone,
  variantsOf,
  WRITE,
  signUpShopper,
} from './helpers';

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

async function noAxeViolations(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
  ).toEqual([]);
}

test.beforeAll(async ({ baseURL }) => {
  // Start from an empty team so the 3 slots are free.
  const owner = await ownerApi(baseURL);
  const team = (await (await owner.get('/api/admin/team')).json()) as { admins: { id: string }[] };
  for (const a of team.admins) {
    await owner.delete(`/api/admin/team/${a.id}`, { headers: WRITE });
  }
  await owner.dispose();
});

test.afterAll(async ({ request }) => {
  await hook(request, '/settings/reset');
});

test('the owner creates 3 admins and the 4th is refused', async ({ page, baseURL }) => {
  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  const nav = page.getByRole('navigation', { name: 'Admin' });
  await expect(nav.getByRole('link', { name: 'team' })).toBeVisible();
  await nav.getByRole('link', { name: 'team' }).click();
  await expect(page.getByText('0 of 3 used')).toBeVisible();

  for (let i = 1; i <= 3; i++) {
    await page.getByRole('button', { name: 'add an admin' }).click();
    const dialog = page.getByRole('dialog', { name: 'add an admin' });
    await dialog.getByLabel('name').fill(`packer ${i}`);
    await dialog.getByLabel('email').fill(`packer${i}-${Date.now()}@example.com`);
    await dialog.getByLabel('first password').fill(TEAM_PASSWORD);
    await dialog.getByRole('button', { name: 'save' }).click();
    await expect(page.getByText(`${i} of 3 used`)).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'add an admin' })).toBeDisabled();

  // The server refuses a 4th even if someone calls the API directly.
  const owner = await ownerApi(baseURL);
  const fourth = await owner.post('/api/admin/team', {
    headers: WRITE,
    data: {
      name: 'one too many',
      email: `extra-${Date.now()}@example.com`,
      password: TEAM_PASSWORD,
      permissions: ['orders'],
    },
  });
  expect(fourth.status()).toBe(409);
  expect(((await fourth.json()) as { error: { code: string } }).error.code).toBe('admin_cap');

  // Disabling one frees a slot.
  await page.getByRole('button', { name: /^disable packer 1$/ }).click();
  await expect(page.getByText('2 of 3 used')).toBeVisible();
  await expect(page.getByRole('button', { name: 'add an admin' })).toBeEnabled();

  // Every change is in the audit log.
  await page
    .getByRole('navigation', { name: 'Admin' })
    .getByRole('link', { name: 'audit log' })
    .click();
  await expect(page.getByRole('cell', { name: 'team update' }).first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'team create' }).first()).toBeVisible();
  await owner.dispose();
});

test('an orders-only admin sees only orders and gets 403 on products and settings', async ({
  browser,
  baseURL,
}) => {
  const owner = await ownerApi(baseURL);
  const team = (await (await owner.get('/api/admin/team')).json()) as {
    admins: { id: string; name: string; status: string }[];
  };
  // Free a slot and create the orders-only admin.
  for (const a of team.admins.filter((x) => x.status === 'active')) {
    await owner.delete(`/api/admin/team/${a.id}`, { headers: WRITE });
  }
  const email = `orders-${Date.now()}@example.com`;
  const created = await owner.post('/api/admin/team', {
    headers: WRITE,
    data: { name: 'orders only', email, password: TEAM_PASSWORD, permissions: ['orders'] },
  });
  expect(created.status()).toBe(201);
  await owner.dispose();

  const ctx = await browser.newContext({ baseURL: baseURL ?? undefined });
  const page = await ctx.newPage();
  await signInAdmin(page, email, TEAM_PASSWORD);
  const nav = page.getByRole('navigation', { name: 'Admin' });
  await expect(nav.getByRole('link', { name: 'orders' })).toBeVisible();
  for (const hidden of [
    'products',
    'sign-in & checkout',
    'coupons',
    'customers',
    'team',
    'audit log',
  ]) {
    await expect(nav.getByRole('link', { name: hidden })).toHaveCount(0);
  }
  await page.goto('/admin/products');
  await expect(page.getByRole('heading', { name: 'no access' })).toBeVisible();
  await page.goto('/admin/settings');
  await expect(page.getByRole('heading', { name: 'no access' })).toBeVisible();

  expect((await page.request.get('/api/admin/products')).status()).toBe(403);
  expect((await page.request.get('/api/admin/settings/checkout')).status()).toBe(403);
  expect(
    (await page.request.put('/api/admin/settings/checkout', { headers: WRITE, data: {} })).status(),
  ).toBe(403);
  expect((await page.request.get('/api/admin/orders')).status()).toBe(200);
  await ctx.close();
});

test('turning COD off in the admin shows at checkout within 10 seconds', async ({
  page,
  browser,
  baseURL,
}) => {
  const shopper = await browser.newContext({ baseURL: baseURL ?? undefined });
  const shop = await shopper.newPage();
  await signUpShopper(shop.request);
  await addToBag(shop, 'bunny-plush-bag-charm');
  await shop.goto('/checkout');
  await fillCheckout(shop, randomPhone());
  await expect(shop.locator('#pay-cod-sub')).toHaveText('Cash on delivery available (₹39 fee).');

  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  await page
    .getByRole('navigation', { name: 'Admin' })
    .getByRole('link', { name: 'sign-in & checkout' })
    .click();
  const cod = page.getByRole('switch', { name: 'cash on delivery' });
  await expect(cod).toBeChecked();
  await cod.click();
  await expect(page.getByText('Cash on delivery is switched off right now.')).toBeVisible(); // live summary
  await page.getByRole('button', { name: 'save settings' }).click();
  await expect(page.getByText('Saved. Checkout uses the new rules straight away.')).toBeVisible();

  // The shopper changes anything (here: the pincode) and the next quote has the new rule.
  await shop.getByLabel('pincode', { exact: true }).fill('500034');
  await expect(shop.locator('#pay-cod-sub')).toHaveText(
    /^Cash on delivery isn['’]t available right now\./,
    {
      timeout: 10_000,
    },
  );
  await expect(shop.getByRole('radio', { name: /cash on delivery/ })).toBeDisabled();
  await shopper.close();
  await hook(page.request, '/settings/reset');
});

test('shipping an order needs the courier and AWB', async ({ page, request }) => {
  const [v] = await variantsOf(request, 'tiny-heart-studs-set-of-6');
  const placed = await placeOrder(request, {
    items: [{ variantId: v?.id ?? '', quantity: 1 }],
    paymentMethod: 'cod',
  });
  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  await page.goto(`/admin/orders?q=${placed.order.number}`);
  await page.getByRole('link', { name: placed.order.number }).click();
  await expect(page.getByRole('heading', { name: `order ${placed.order.number}` })).toBeVisible();

  await page.getByRole('button', { name: 'mark packed' }).click();
  await page
    .getByRole('dialog', { name: 'mark packed' })
    .getByRole('button', { name: 'confirm' })
    .click();
  await expect(page.getByRole('button', { name: 'mark shipped' })).toBeVisible();

  await page.getByRole('button', { name: 'mark shipped' }).click();
  const ship = page.getByRole('dialog', { name: 'mark shipped' });
  await ship.getByRole('button', { name: 'confirm' }).click();
  await expect(ship.getByText('Add the AWB (tracking) number.')).toBeVisible();
  await expect(ship.getByLabel('courier')).toBeFocused();

  // The API refuses too, not just the form.
  const id = new URL(page.url()).pathname.split('/').pop() ?? '';
  const direct = await page.request.patch(`/api/admin/orders/${id}/status`, {
    headers: WRITE,
    data: { status: 'shipped', courier: 'Delhivery' },
  });
  expect(direct.status()).toBe(400);

  await ship.getByLabel('courier').fill('Delhivery');
  await ship.getByLabel('AWB (tracking) number').fill('DL55501234');
  await ship.getByRole('button', { name: 'confirm' }).click();
  await expect(page.getByText('Delhivery · AWB DL55501234').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'mark delivered' })).toBeVisible();

  // The shopper's tracking shows it.
  const res = await request.get(`/api/orders/${placed.order.number}?t=${placed.accessToken}`);
  const { order } = (await res.json()) as { order: { status: string; awb: string } };
  expect(order).toMatchObject({ status: 'shipped', awb: 'DL55501234' });
});

test('a product created in the admin is in the shop', async ({ page }) => {
  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  await page.goto('/admin/products/new');
  const name = `Velvet Bow Clip ${Date.now().toString(36)}`;
  await page.getByLabel('name', { exact: true }).fill(name);
  await page.getByRole('combobox', { name: 'category' }).click();
  await page.getByRole('option', { name: 'hair' }).click();
  await page.getByRole('combobox', { name: 'status' }).click();
  await page.getByRole('option', { name: 'active' }).click();
  await page.getByLabel('SKU 1').fill(`HR-VB-${Date.now().toString(36).toUpperCase()}`);
  await page.getByLabel('price 1 (₹)').fill('249');
  await page.getByLabel('MRP 1 (₹)').fill('299');
  await page.getByLabel('stock 1').fill('15');
  await page.getByRole('button', { name: 'create product' }).click();
  await expect(page.getByRole('heading', { name: `edit: ${name}` })).toBeVisible();

  const slug = await page.getByLabel('slug (web address)').inputValue();
  await page.goto(`/products/${slug}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(name.toLowerCase());
});

test('admin pages have no WCAG 2.2 AA violations', async ({ page }) => {
  await signInAdmin(page, E2E_OWNER.email, E2E_OWNER.password);
  for (const path of ['/admin', '/admin/orders', '/admin/settings', '/admin/team']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    await noAxeViolations(page);
  }
});
