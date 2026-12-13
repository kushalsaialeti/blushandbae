/**
 * Phase 4: bag, checkout and payments, end to end against the mock payment provider (the same
 * signature checks as Razorpay). Section 13 checklist: prepaid order paid · COD order placed ·
 * tampered signature rejected · duplicate webhook ignored · expired order restocks. The COD rules
 * live in cod-rules.spec.ts (they change store-wide settings, so they run on their own).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  addToBag,
  fillCheckout,
  hook,
  isMobile,
  openSummary,
  placeOrder,
  randomPhone,
  signUpShopper,
  variantsOf,
  WRITE,
} from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test.describe('bag', () => {
  test.beforeEach(async ({ page }) => {
    await signUpShopper(page.request);
  });

  test('the drawer and the bag page lead to checkout; lines can move to the wishlist', async ({
    page,
  }) => {
    const drawer = await addToBag(page, 'cherry-bow-keychain');
    await drawer.getByRole('link', { name: 'view bag' }).click();
    await expect(page).toHaveURL(/\/bag$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('bag');
    const plus = page
      .getByRole('main')
      .getByRole('button', { name: 'Increase quantity of Cherry Bow Keychain' });
    await plus.click();
    await expect(page.getByText(/^Quantity\s*2$/)).toBeAttached();
    await page.getByRole('button', { name: 'Move Cherry Bow Keychain to wishlist' }).click();
    await expect(page.getByText('your bag is')).toBeVisible();
    await page.goto('/wishlist');
    await expect(page.getByText('1 saved piece')).toBeVisible();

    await addToBag(page, 'cherry-bow-keychain');
    await page.goto('/bag');
    await page.getByRole('link', { name: 'checkout securely' }).click();
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('almost');
  });

  test('checkout with an empty bag says so', async ({ page }) => {
    await page.goto('/checkout');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('your bag is');
  });
});

test.describe('checkout', () => {
  test.beforeEach(async ({ page }) => {
    await signUpShopper(page.request);
  });

  test('prepaid order is paid and confirmed', async ({ page }) => {
    await addToBag(page, 'bunny-plush-bag-charm');
    await page.goto('/checkout');
    await fillCheckout(page, randomPhone());
    // ₹349 + ₹79 shipping − ₹50 prepaid saving.
    const pay = page.getByRole('button', { name: 'pay ₹378' });
    await expect(pay).toBeEnabled();
    await pay.click();
    const sheet = page.getByRole('dialog', { name: 'test payment' });
    await sheet.getByRole('button', { name: 'pay ₹378 (test)' }).click();

    await expect(page).toHaveURL(/\/orders\/BB\d+\/success\?t=/, { timeout: 30_000 });
    await expect(page.getByRole('heading', { level: 1 })).toContainText('thank you');
    await expect(page.getByText(/Payment received and your order is confirmed/)).toBeVisible();
    await expect(page.getByText('Bunny Plush Bag Charm')).toBeVisible();
    await expect(page.getByText('prepaid saving')).toBeVisible();
    // The bag is empty once the order is confirmed.
    await expect(page.getByRole('button', { name: /^Bag, 0 items/ })).toBeVisible();
  });

  test('cash on delivery order is placed', async ({ page }) => {
    await addToBag(page, 'velvet-scrunchies-set-of-5');
    await page.goto('/checkout');
    const phone = randomPhone();
    await fillCheckout(page, phone);
    const cod = page.getByRole('radio', { name: /cash on delivery/ });
    await expect(cod).toBeEnabled();
    await cod.check();
    // ₹349 + ₹79 shipping + ₹39 COD fee, no prepaid saving.
    await openSummary(page);
    await expect(page.getByText('cash on delivery fee')).toBeVisible();
    await page.getByRole('button', { name: 'place order · ₹467' }).click();

    await expect(page).toHaveURL(/\/orders\/BB\d+\/success/, { timeout: 30_000 });
    await expect(page.getByText(/cash on delivery order is confirmed/)).toBeVisible();
    await expect(page.getByText('to pay on delivery')).toBeVisible();
    const number = (await page.getByText(/^#BB\d+$/).textContent())?.slice(1) ?? '';

    await page.getByRole('main').getByRole('link', { name: 'track order' }).click();
    await expect(page.getByLabel('order number')).toHaveValue(number);
    await page.getByLabel('mobile number used for the order').fill(phone);
    await page.getByRole('button', { name: 'track order' }).click();
    await expect(page.getByText(/cash on delivery order is confirmed/)).toBeVisible();
  });

  test('a coupon and a gift note are priced by the server', async ({ page }) => {
    await addToBag(page, 'glass-can-tumbler-bamboo-lid');
    await page.goto('/checkout');
    await fillCheckout(page, randomPhone());
    await openSummary(page);
    await page.getByLabel('Coupon code').fill('hellobae');
    await page.getByRole('button', { name: 'apply' }).click();
    await expect(page.getByText(/HELLOBAE applied, ₹100 off/)).toBeVisible();
    await page.getByRole('checkbox', { name: /make it a gift/ }).click();
    await page.getByLabel('gift note (optional)').fill('happy 21st, bestie');
    // ₹549 − ₹100 = ₹449 + ₹79 shipping + ₹49 wrap − ₹50 prepaid.
    await expect(page.getByRole('button', { name: 'pay ₹527' })).toBeVisible();
    await page.getByLabel('Coupon code').fill('NOPE99');
    await page.getByRole('button', { name: 'remove' }).click();
    await expect(page.getByRole('button', { name: 'pay ₹627' })).toBeVisible();
  });

  test('a declined payment can be retried on the same order', async ({ page }) => {
    await addToBag(page, 'pearl-hair-clips-set-of-4');
    await page.goto('/checkout');
    await fillCheckout(page, randomPhone());
    await page.getByRole('button', { name: /^pay ₹/ }).click();
    await page.getByRole('button', { name: 'decline payment (test)' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Nothing was charged' })).toBeVisible();
    await page.getByRole('button', { name: /^pay ₹/ }).click();
    await page.getByRole('button', { name: /^pay ₹\d+ \(test\)$/ }).click();
    await expect(page).toHaveURL(/\/orders\/BB\d+\/success/, { timeout: 30_000 });
  });

  test('a tampered payment signature is rejected', async ({ page }) => {
    await page.route('**/api/payments/verify', async (route) => {
      const body = route.request().postDataJSON() as Record<string, string>;
      const sig = body.signature ?? '';
      await route.continue({
        postData: JSON.stringify({
          ...body,
          signature: `${sig.slice(0, -1)}${sig.endsWith('0') ? '1' : '0'}`,
        }),
      });
    });
    await addToBag(page, 'crystal-ear-cuff');
    await page.goto('/checkout');
    await fillCheckout(page, randomPhone());
    await page.getByRole('button', { name: /^pay ₹/ }).click();
    await page.getByRole('button', { name: /^pay ₹\d+ \(test\)$/ }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'We couldn’t verify this payment' }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/checkout$/);
  });

  test('missing details are flagged on their fields', async ({ page }) => {
    await addToBag(page, 'rose-gold-teardrop-studs');
    await page.goto('/checkout');
    await page.getByLabel('mobile number', { exact: true }).fill('12345');
    await page.getByRole('button', { name: /^pay ₹/ }).click();
    // The signed-in shopper's name is filled in already, so the first field to fix is the phone.
    await expect(page.getByLabel('mobile number', { exact: true })).toBeFocused();
    await expect(page.getByLabel('mobile number', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(page.getByText('Enter a valid 10-digit mobile number.')).toBeVisible();
  });

  test('checkout has no WCAG 2.2 AA violations', async ({ page }) => {
    await addToBag(page, 'tiny-heart-studs-set-of-6');
    await page.goto('/checkout');
    await fillCheckout(page, randomPhone());
    await expect(page.getByRole('button', { name: /^pay ₹/ })).toBeEnabled();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
      ),
    ).toEqual([]);
  });
});

test.describe('payments (API level)', () => {
  test.beforeEach(({ page }) => {
    test.skip(isMobile(page), 'server behaviour; checked once');
  });

  test('a duplicate webhook is ignored', async ({ request }) => {
    const [v] = await variantsOf(request, 'heart-locket-bracelet');
    const placed = await placeOrder(request, {
      items: [{ variantId: v?.id ?? '', quantity: 1 }],
      paymentMethod: 'online',
    });
    const body = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: `pay_e2e_${Date.now()}`,
            order_id: placed.payment?.gatewayOrderId,
            amount: placed.order.total,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    });
    const { signature } = (await hook(request, '/webhook-signature', { body })) as {
      signature: string;
    };
    const send = () =>
      request.post('/api/payments/webhook', {
        headers: {
          'content-type': 'application/json',
          'x-razorpay-signature': signature,
          'x-razorpay-event-id': `evt_e2e_${placed.order.number}`,
        },
        data: body,
      });
    expect(await (await send()).json()).toEqual({ ok: true, duplicate: false });
    expect(await (await send()).json()).toEqual({ ok: true, duplicate: true });

    const view = await request.get(`/api/orders/${placed.order.number}?t=${placed.accessToken}`);
    expect(((await view.json()) as { order: { status: string } }).order.status).toBe('confirmed');

    const forged = await request.post('/api/payments/webhook', {
      headers: { 'content-type': 'application/json', 'x-razorpay-signature': 'a'.repeat(64) },
      data: body,
    });
    expect(forged.status()).toBe(400);
  });

  test('an expired unpaid order is cancelled and its stock comes back', async ({
    page,
    request,
  }) => {
    const slug = 'kitkat-bouquet-12';
    const [before] = await variantsOf(request, slug);
    const placed = await placeOrder(request, {
      items: [{ variantId: before?.id ?? '', quantity: 2 }],
      paymentMethod: 'online',
    });
    expect((await variantsOf(request, slug))[0]?.stock).toBe((before?.stock ?? 0) - 2);

    expect(await hook(request, `/orders/${placed.order.number}/expire`)).toEqual({ expired: true });
    expect((await variantsOf(request, slug))[0]?.stock).toBe(before?.stock);

    await page.goto(`/orders/${placed.order.number}/success?t=${placed.accessToken}`);
    await expect(
      page.getByText('This order was cancelled because the payment wasn’t completed.'),
    ).toBeVisible();
    const retry = await request.post(`/api/orders/${placed.order.number}/pay`, {
      headers: WRITE,
    });
    expect(retry.status()).toBe(409);
  });

  test('a signed-out shopper is sent to sign in before checkout, and the API refuses guest orders', async ({
    page,
    request,
  }) => {
    await page.context().clearCookies();
    await addToBag(page, 'cherry-bow-keychain');
    await page.goto('/checkout');
    await expect(page).toHaveURL(/\/login\?next=%2Fcheckout$/);
    await expect(page.getByText('Sign in to check out. Your bag is saved.')).toBeVisible();

    const [v] = await variantsOf(request, 'cherry-bow-keychain');
    const res = await page.request.post('/api/orders', {
      headers: WRITE,
      data: { items: [{ variantId: v?.id ?? '', quantity: 1 }], paymentMethod: 'cod' },
    });
    expect(res.status()).toBe(401);
  });

  test('the success page needs the order token', async ({ page, request }) => {
    const [v] = await variantsOf(request, 'zari-potli-bag');
    const placed = await placeOrder(request, {
      items: [{ variantId: v?.id ?? '', quantity: 1 }],
      paymentMethod: 'cod',
    });
    const res = await page.goto(`/orders/${placed.order.number}/success?t=${'x'.repeat(40)}`);
    expect(res?.status()).toBe(404);
    await page.goto(`/orders/${placed.order.number}/success?t=${placed.accessToken}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('thank you');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
      ),
    ).toEqual([]);
  });
});
