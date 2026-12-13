/**
 * Phase 6: accounts. Section 13 checklist: guest wishlist merges on login · review appears after
 * approval. Plus sign in / out, password reset by email, addresses, profile and checkout prefill.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, request as pwRequest, test, type Page } from '@playwright/test';
import { E2E_ADMIN, hook, randomPhone, uniqueEmail, variantsOf, WRITE } from './helpers';

const PASSWORD = 'a-long-password-1';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function registerViaForm(page: Page, email: string, next?: string) {
  await page.goto(next ? `/register?next=${encodeURIComponent(next)}` : '/register');
  await page.getByLabel('your name').fill('Riya Sharma');
  await page.getByLabel('email').fill(email);
  await page.getByLabel('password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'create account' }).click();
}

async function signInViaForm(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel('email').fill(email);
  await page.getByLabel('password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'sign in' }).click();
}

async function expectNoAxeViolations(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
  ).toEqual([]);
}

test.describe('sign in and the wishlist', () => {
  test('a guest heart asks for an account, is saved after sign-up and follows it to a new device', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    await page.goto('/products/bunny-plush-bag-charm');
    await page.getByRole('button', { name: 'Save Bunny Plush Bag Charm to wishlist' }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fproducts%2Fbunny-plush-bag-charm$/);
    await page.getByRole('link', { name: 'create an account' }).click();
    // Let the form finish loading first: typing before React takes over is wiped on a slow dev server.
    await expect(page).toHaveURL(/\/register\?next=/);
    await page.waitForLoadState('networkidle');
    const email = uniqueEmail('merge');
    await page.getByLabel('your name').fill('Riya Sharma');
    await page.getByLabel('email').fill(email);
    await page.getByLabel('password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'create account' }).click();
    // Back on the product, with the heart the guest tapped now saved.
    await expect(page).toHaveURL(/\/products\/bunny-plush-bag-charm$/);
    await expect(
      page.getByRole('button', { name: 'Remove Bunny Plush Bag Charm from wishlist' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/products/cherry-bow-keychain');
    await page.getByRole('button', { name: 'Save Cherry Bow Keychain to wishlist' }).click();
    await expect(
      page.getByRole('button', { name: 'Remove Cherry Bow Keychain from wishlist' }),
    ).toBeVisible();

    // A different device, signed out, is asked to sign in; after it does, it sees both pieces.
    const other = await browser.newContext({ baseURL: baseURL ?? undefined });
    const phone = await other.newPage();
    await phone.goto('/wishlist');
    await expect(phone.getByText('sign in to see your wishlist')).toBeVisible();
    await phone.goto('/login?next=%2Fwishlist');
    await signInViaForm(phone, email);
    await expect(phone).toHaveURL(/\/wishlist$/);
    await expect(phone.getByText('2 saved pieces')).toBeVisible();
    await expect(
      phone.getByRole('article').filter({ hasText: 'Bunny Plush Bag Charm' }),
    ).toBeVisible();

    // Hearts toggled while signed in are saved to the account too.
    await phone.getByRole('button', { name: 'Remove Cherry Bow Keychain from wishlist' }).click();
    await expect(phone.getByText('1 saved piece')).toBeVisible();
    await expect
      .poll(async () => {
        const r = await phone.request.get('/api/me/wishlist');
        return ((await r.json()) as { productIds: string[] }).productIds.length;
      })
      .toBe(1);
    await other.close();
  });

  test('account pages send guests to sign in and back', async ({ page }) => {
    const email = uniqueEmail('guard');
    const res = await page.request.post('/api/auth/register', {
      headers: WRITE,
      data: { name: 'meher', email, password: PASSWORD },
    });
    expect(res.status()).toBe(201);
    await page.context().clearCookies();
    await page.goto('/account/profile');
    await expect(page).toHaveURL(/\/login\?next=%2Faccount%2Fprofile$/);
    await page.getByLabel('password', { exact: true }).fill('wrong-password-1');
    await page.getByLabel('email').fill(email);
    await page.getByRole('button', { name: 'sign in' }).click();
    await expect(page.getByText('That email and password don’t match.')).toBeVisible();
    await signInViaForm(page, email);
    await expect(page).toHaveURL(/\/account\/profile$/);
    await page.getByRole('button', { name: 'sign out' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login/);
  });

  test('forgot password → emailed link → new password works once', async ({ page, request }) => {
    const email = uniqueEmail('reset');
    await request.post('/api/auth/register', {
      headers: WRITE,
      data: { name: 'zoya', email, password: PASSWORD },
    });
    await page.goto('/forgot-password');
    await page.getByLabel('email').fill(email);
    await page.getByRole('button', { name: 'email me a link' }).click();
    await expect(page.getByText(/we’ve emailed a link/)).toBeVisible();

    const res = await request.get(`/api/test-hooks/outbox?to=${encodeURIComponent(email)}`);
    const { emails } = (await res.json()) as { emails: { subject: string; text: string }[] };
    expect(emails[0]?.subject).toBe('Reset your blush & bae password');
    const link = /https?:\/\/\S+\/reset-password\?token=[a-f0-9]+/.exec(emails[0]?.text ?? '')?.[0];
    expect(link).toBeTruthy();
    const path = new URL(link ?? '').pathname + new URL(link ?? '').search;

    await page.goto(path);
    await page.getByLabel('new password', { exact: true }).fill('my-new-password-9');
    await page.getByLabel('type it again', { exact: true }).fill('my-new-password-9');
    await page.getByRole('button', { name: 'save new password' }).click();
    await expect(page.getByText('Your password is changed.')).toBeVisible();

    await page.goto(path);
    await page.getByLabel('new password', { exact: true }).fill('another-password-9');
    await page.getByLabel('type it again', { exact: true }).fill('another-password-9');
    await page.getByRole('button', { name: 'save new password' }).click();
    await expect(page.getByText(/expired or was already used/)).toBeVisible();

    await page.goto('/login');
    await signInViaForm(page, email, 'my-new-password-9');
    await expect(page).toHaveURL(/\/account$/);
  });

  test('sign-in pages have no WCAG 2.2 AA violations', async ({ page }) => {
    for (const path of ['/login', '/register', '/forgot-password']) {
      await page.goto(path);
      await expectNoAxeViolations(page);
    }
  });
});

test.describe('the account', () => {
  test('a review appears on the product page only after it is approved', async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    const email = uniqueEmail('review');
    await registerViaForm(page, email);
    await expect(page).toHaveURL(/\/account$/);

    // An order placed while signed in belongs to the account.
    const slug = 'satin-bow-claw-clips-set-of-3';
    const [v] = await variantsOf(page.request, slug);
    const phone = randomPhone();
    const placed = await page.request.post('/api/orders', {
      headers: WRITE,
      data: {
        items: [{ variantId: v?.id ?? '', quantity: 1 }],
        paymentMethod: 'cod',
        contact: { name: 'Riya Sharma', phone, email },
        shippingAddress: {
          name: 'Riya Sharma',
          phone,
          line1: '4b rose residency, jubilee hills',
          city: 'Hyderabad',
          state: 'Telangana',
          pincode: '500033',
        },
      },
    });
    expect(placed.status()).toBe(201);
    const { order } = (await placed.json()) as { order: { number: string } };
    await hook(page.request, `/orders/${order.number}/status`, { status: 'delivered' });

    await page.goto('/account');
    await page.getByRole('link', { name: new RegExp(`#${order.number}`) }).click();
    await expect(page.getByRole('heading', { name: `order #${order.number}` })).toBeVisible();
    await page.getByRole('button', { name: /^write a review/ }).click();
    const dialog = page.getByRole('dialog', { name: 'write a review' });
    const title = `so cute on her ${Date.now().toString(36)}`;
    await dialog.getByRole('button', { name: 'send review' }).click();
    await expect(dialog.getByText('Pick a star rating.')).toBeVisible();
    await dialog.getByRole('radio', { name: '5 stars' }).check();
    await dialog.getByLabel('title').fill(title);
    await dialog.getByLabel('your review').fill('The bows hold all day and look lovely in photos.');
    await dialog.getByRole('button', { name: 'send review' }).click();
    await expect(page.getByText('review sent, waiting for approval')).toBeVisible();

    await page.goto(`/products/${slug}`);
    await expect(page.locator('#reviews')).toBeVisible();
    await expect(page.getByText(title)).toHaveCount(0);

    // A team member approves it (the admin screen comes in Phase 7; the API is live).
    const admin = await pwRequest.newContext({ baseURL: baseURL ?? undefined });
    const login = await admin.post('/api/admin/auth/login', { headers: WRITE, data: E2E_ADMIN });
    expect(login.status()).toBe(200);
    const queue = (await (
      await admin.get('/api/admin/reviews?status=pending&limit=50')
    ).json()) as {
      items: { id: string; title: string }[];
    };
    const mine = queue.items.find((r) => r.title === title);
    expect(mine).toBeTruthy();
    const ok = await admin.patch(`/api/admin/reviews/${mine?.id ?? ''}`, {
      headers: WRITE,
      data: { status: 'approved' },
    });
    expect(ok.status()).toBe(200);
    await admin.dispose();

    await page.reload();
    await expect(page.getByText(title)).toBeVisible();
    await expect(page.locator('#reviews').getByText('verified buyer').first()).toBeVisible();
  });

  test('addresses, profile and a pre-filled checkout', async ({ page }) => {
    const email = uniqueEmail('address');
    await registerViaForm(page, email, '/account/addresses');
    await expect(page).toHaveURL(/\/account\/addresses$/);
    await expect(page.getByText('No saved addresses yet.')).toBeVisible();

    await page.getByRole('button', { name: 'add an address' }).click();
    const dialog = page.getByRole('dialog', { name: 'add an address' });
    await dialog.getByRole('button', { name: 'save address' }).click();
    await expect(dialog.getByLabel('full name')).toBeFocused();
    await dialog.getByLabel('full name').fill('Riya Sharma');
    await dialog.getByLabel('mobile number').fill('9876543210');
    await dialog.getByLabel('pincode').fill('500033');
    await dialog.getByLabel('house, street, area').fill('4B Rose Residency, Jubilee Hills');
    await dialog.getByLabel('city').fill('Hyderabad');
    await dialog.getByLabel('state').fill('Telangana');
    await dialog.getByRole('button', { name: 'save address' }).click();
    await expect(page.getByText('default', { exact: true })).toBeVisible();
    await expect(
      page.getByText(/4B Rose Residency, Jubilee Hills, Hyderabad, Telangana 500033/),
    ).toBeVisible();

    await page.getByRole('link', { name: 'profile' }).click();
    await page.getByLabel('mobile number').fill('9876501234');
    await page.getByRole('button', { name: 'save details' }).click();
    await expect(page.getByText('Saved.')).toBeVisible();

    // Checkout starts from the account: details and the default address are filled in.
    await page.goto('/products/lip-oil-rosewood');
    await page
      .getByRole('button', { name: /^add to bag/ })
      .first()
      .click();
    await page.goto('/checkout');
    await expect(page.getByLabel('full name', { exact: true })).toHaveValue('Riya Sharma');
    await expect(page.getByLabel('email', { exact: true })).toHaveValue(email);
    await expect(page.getByLabel('mobile number', { exact: true })).toHaveValue('9876501234');
    await expect(page.getByRole('radio', { name: /Riya Sharma/ })).toBeChecked();
    await expect(page.getByLabel('pincode', { exact: true })).toHaveValue('500033');
    await expect(page.getByLabel('house, street, area', { exact: true })).toHaveValue(
      '4B Rose Residency, Jubilee Hills',
    );
  });

  test('account pages have no WCAG 2.2 AA violations', async ({ page }) => {
    await registerViaForm(page, uniqueEmail('axe'));
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByText('No orders yet.')).toBeVisible();
    await expectNoAxeViolations(page);
    await page.goto('/account/profile');
    await expect(page.getByRole('heading', { name: 'change password' })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
