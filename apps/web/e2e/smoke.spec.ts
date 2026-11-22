import { expect, test } from '@playwright/test';

test('the web app renders with the shared money formatter', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('all in one place');
  await expect(
    page
      .getByText(/free shipping above ₹799/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-IN');
});

test('the web app proxies /api to the Express API', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});
