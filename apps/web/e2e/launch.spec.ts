/**
 * Phase 8: SEO, security headers and analytics events, end to end.
 */
import { expect, test } from '@playwright/test';
import { fillCheckout, isMobile, randomPhone, signUpShopper } from './helpers';

test.describe('SEO', () => {
  test.beforeEach(({ page }) => {
    test.skip(isMobile(page), 'same responses on every device');
  });

  test('the sitemap lists products, categories and collections; robots keeps private pages out', async ({
    request,
  }) => {
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('/products/bunny-plush-bag-charm');
    expect(sitemap).toContain('/shop/jewellery');
    expect(sitemap).toContain('/collections/coquette-edit');
    expect(sitemap).toContain('/gifting/build');
    expect(sitemap).not.toContain('/admin');
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toMatch(/Disallow: \/admin/);
    expect(robots).toMatch(/Disallow: \/checkout/);
    expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/);
  });

  test('product pages carry Product and BreadcrumbList data, a canonical and share tags', async ({
    page,
  }) => {
    await page.goto('/products/pearl-drop-huggie-hoops');
    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    const data = blocks.map((b) => JSON.parse(b) as Record<string, unknown>);
    const product = data.find((d) => d['@type'] === 'Product') as
      | { name: string; offers: { price: string; priceCurrency: string; availability: string }[] }
      | undefined;
    expect(product?.name).toBe('Pearl Drop Huggie Hoops');
    expect(product?.offers[0]).toMatchObject({
      price: '649.00',
      priceCurrency: 'INR',
      availability: 'https://schema.org/InStock',
    });
    expect(data.some((d) => d['@type'] === 'BreadcrumbList')).toBe(true);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      /\/products\/pearl-drop-huggie-hoops$/,
    );
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      'content',
      'Pearl Drop Huggie Hoops · blush & bae',
    );
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-IN');
  });

  test('pages send the security headers', async ({ request }) => {
    const res = await request.get('/');
    const h = res.headers();
    expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(h['content-security-policy']).toContain('https://checkout.razorpay.com');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
  });
});

test.describe('analytics events', () => {
  test('view_item, add_to_cart, begin_checkout and purchase reach the dataLayer', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      (window as unknown as { dataLayer: unknown[] }).dataLayer = [];
    });
    const events = () =>
      page.evaluate(() =>
        (window as unknown as { dataLayer: { event?: string }[] }).dataLayer
          .map((e) => e.event)
          .filter(Boolean),
      );

    await page.goto('/products/bunny-plush-bag-charm');
    await expect.poll(events).toContain('view_item');
    await page
      .getByRole('button', { name: /^add to bag/ })
      .first()
      .click();
    await expect.poll(events).toContain('add_to_cart');

    await signUpShopper(page.request);
    await page.goto('/checkout');
    await fillCheckout(page, randomPhone());
    await expect.poll(events).toContain('begin_checkout');
    await page.getByRole('button', { name: /^pay ₹/ }).click();
    await page.getByRole('button', { name: /^pay ₹[\d,.]+ \(test\)$/ }).click();
    await expect(page).toHaveURL(/\/orders\/BB\d+\/success/, { timeout: 30_000 });
    await expect.poll(events).toContain('purchase');

    const purchase = await page.evaluate(
      () =>
        (
          window as unknown as { dataLayer: { event?: string; ecommerce?: unknown }[] }
        ).dataLayer.find((e) => e.event === 'purchase')?.ecommerce,
    );
    expect(purchase).toMatchObject({ currency: 'INR', value: 378 });
    expect(JSON.stringify(purchase)).not.toMatch(/@|9\d{9}/);

    // A reload of the success page doesn't count the sale twice.
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('thank you');
    await page.waitForTimeout(500);
    expect((await events()).filter((e) => e === 'purchase')).toHaveLength(0);
  });
});
