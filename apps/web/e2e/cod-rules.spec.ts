/**
 * Phase 4 checklist: "COD blocked by each rule shows its reason". Each rule needs a store-wide
 * setting or a shopper history, so this file runs serially in its own project after the others,
 * and puts the settings back after every test.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  addressFor,
  addToBag,
  fillCheckout,
  hook,
  placeOrder,
  randomPhone,
  variantsOf,
  WRITE,
  signUpShopper,
} from './helpers';

test.describe.configure({ mode: 'serial' });

test.afterEach(async ({ request }) => {
  await hook(request, '/settings/reset');
});

async function checkoutWith(page: Page, phone: string, pincode = '500033') {
  await signUpShopper(page.request);
  await addToBag(page, 'bunny-plush-bag-charm');
  await page.goto('/checkout');
  await fillCheckout(page, phone, pincode);
}

async function expectCodBlocked(page: Page, reason: RegExp) {
  const cod = page.getByRole('radio', { name: /cash on delivery/ });
  await expect(page.locator('#pay-cod-sub')).toHaveText(reason);
  await expect(cod).toBeDisabled();
  // The other method stays available and the button still works.
  await expect(page.getByRole('button', { name: /^pay ₹/ })).toBeEnabled();
}

test('COD is offered when nothing blocks it, and needs a pincode first', async ({ page }) => {
  await signUpShopper(page.request);
  await addToBag(page, 'bunny-plush-bag-charm');
  await page.goto('/checkout');
  await expect(page.locator('#pay-cod-sub')).toHaveText(
    'Enter your pincode to check cash on delivery.',
  );
  await expect(page.getByRole('radio', { name: /cash on delivery/ })).toBeDisabled();
  await fillCheckout(page, randomPhone());
  await expect(page.locator('#pay-cod-sub')).toHaveText('Cash on delivery available (₹39 fee).');
  await expect(page.getByRole('radio', { name: /cash on delivery/ })).toBeEnabled();
});

test('switched off by the owner', async ({ page, request }) => {
  await hook(request, '/settings', { codEnabled: false });
  await checkoutWith(page, randomPhone());
  await expectCodBlocked(page, /^Cash on delivery isn['’]t available right now\./);
});

test('below the minimum order', async ({ page, request }) => {
  await hook(request, '/settings', { codMinOrder: 2000_00 });
  await checkoutWith(page, randomPhone());
  await expectCodBlocked(page, /^Cash on delivery is available on orders from ₹2,000\./);
});

test('above the maximum order', async ({ page, request }) => {
  await hook(request, '/settings', { codMaxOrder: 400_00 });
  await checkoutWith(page, randomPhone());
  await expectCodBlocked(page, /^Cash on delivery is available on orders up to ₹400\./);
});

test('pincode not allowed', async ({ page, request }) => {
  await hook(request, '/settings', { codPincodeMode: 'block', codPincodes: ['500*'] });
  await checkoutWith(page, randomPhone());
  await expectCodBlocked(page, /^Cash on delivery isn['’]t available for 500033 yet\./);
});

test('first order must be prepaid', async ({ page, request }) => {
  await hook(request, '/settings', { codFirstOrderAllowed: false });
  await checkoutWith(page, randomPhone());
  await expectCodBlocked(page, /^Your first order needs to be paid online\./);
});

test('an earlier COD order came back (RTO), matched by phone', async ({ page, request }) => {
  const phone = randomPhone();
  const [v] = await variantsOf(request, 'cherry-bow-keychain');
  const past = await placeOrder(request, {
    items: [{ variantId: v?.id ?? '', quantity: 1 }],
    paymentMethod: 'cod',
    phone,
  });
  await hook(request, `/orders/${past.order.number}/status`, { status: 'rto' });
  await checkoutWith(page, phone);
  await expectCodBlocked(page, /an earlier COD order came back to us/);
});

test('the account is blocked from COD', async ({ page }) => {
  const email = `blocked-${Date.now()}@example.com`;
  // Signing up in the page's own context keeps the session cookie for checkout.
  const res = await page.request.post('/api/auth/register', {
    headers: WRITE,
    data: { name: 'blocked bae', email, password: 'a-long-password-1' },
  });
  expect(res.status()).toBe(201);
  await hook(page.request, '/customers/cod-block', { email, blocked: true });
  await addToBag(page, 'bunny-plush-bag-charm');
  await page.goto('/checkout');
  await fillCheckout(page, randomPhone());
  await expectCodBlocked(page, /^Cash on delivery isn['’]t available on this account\./);
});

test('the server refuses a COD order the rules block, whatever the browser sends', async ({
  request,
}) => {
  await hook(request, '/settings', { codEnabled: false });
  const [v] = await variantsOf(request, 'cherry-bow-keychain');
  await signUpShopper(request);
  const res = await request.post('/api/orders', {
    headers: WRITE,
    data: {
      items: [{ variantId: v?.id ?? '', quantity: 1 }],
      paymentMethod: 'cod',
      ...addressFor(randomPhone()),
    },
  });
  expect(res.status()).toBe(422);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe('cod_unavailable');
});
