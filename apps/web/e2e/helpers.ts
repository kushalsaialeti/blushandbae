/** Shared e2e helpers: test hooks, API shortcuts and the checkout form. */
import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const WRITE = { 'x-bb-client': 'web' };

export const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1440) < 1024;

/** A fresh, valid Indian mobile number per call (COD and coupon rules match by phone). */
export function randomPhone(): string {
  return `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
}

/** One email per phone: coupon rules also match earlier orders by email. */
export const emailFor = (phone: string) => `ananya.${phone}@example.com`;

export async function hook(request: APIRequestContext, path: string, data: object = {}) {
  const res = await request.post(`/api/test-hooks${path}`, { headers: WRITE, data });
  expect(res.status(), `test hook ${path}`).toBeLessThan(300);
  return res.json() as Promise<unknown>;
}

interface VariantInfo {
  id: string;
  name: string;
  stock: number;
}

export async function variantsOf(request: APIRequestContext, slug: string): Promise<VariantInfo[]> {
  const res = await request.get(`/api/catalog/products/${slug}`);
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { product: { variants: VariantInfo[] } };
  return body.product.variants;
}

export function addressFor(phone: string) {
  return {
    contact: { name: 'ananya rao', phone, email: emailFor(phone) },
    shippingAddress: {
      name: 'ananya rao',
      phone,
      line1: '12 rose lane, banjara hills',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500033',
    },
  };
}

export interface PlacedOrder {
  order: { number: string; status: string; total: number };
  accessToken: string;
  payment: { gatewayOrderId: string; amount: number } | null;
}

/**
 * Checkout and the wishlist need an account: signs a fresh shopper up in this request context
 * (for a page, pass `page.request`, which shares the page's cookies). The e2e reset switches
 * email + password sign-in on.
 */
export async function signUpShopper(request: APIRequestContext, tag = 'shopper'): Promise<string> {
  const email = uniqueEmail(tag);
  const res = await request.post('/api/auth/register', {
    headers: WRITE,
    data: { name: 'ananya rao', email, password: 'a-long-password-1' },
  });
  expect(res.status(), 'shopper sign-up').toBe(201);
  return email;
}

/** Places an order through the API as a fresh signed-in shopper (orders need an account). */
export async function placeOrder(
  request: APIRequestContext,
  body: {
    items: { variantId: string; quantity: number }[];
    paymentMethod: 'online' | 'cod';
    phone?: string;
  },
): Promise<PlacedOrder> {
  await signUpShopper(request, 'order');
  const res = await request.post('/api/orders', {
    headers: WRITE,
    data: {
      items: body.items,
      paymentMethod: body.paymentMethod,
      ...addressFor(body.phone ?? randomPhone()),
    },
  });
  expect(res.status()).toBe(201);
  return (await res.json()) as PlacedOrder;
}

/** Product page → add to bag → close the drawer. */
export async function addToBag(page: Page, slug: string, name?: string) {
  await page.goto(`/products/${slug}`);
  if (name) await page.getByRole('textbox', { name: /add her name/i }).fill(name);
  await page
    .getByRole('button', { name: /^add to bag/ })
    .first()
    .click();
  const drawer = page.getByRole('dialog', { name: /your bag/i });
  await expect(drawer).toBeVisible();
  return drawer;
}

export async function fillCheckout(page: Page, phone: string, pincode = '500033') {
  await page.getByLabel('full name', { exact: true }).fill('Ananya Rao');
  await page.getByLabel('mobile number', { exact: true }).fill(phone);
  await page.getByLabel('email', { exact: true }).fill(emailFor(phone));
  await page.getByLabel('pincode', { exact: true }).fill(pincode);
  await page.getByLabel('house, street, area', { exact: true }).fill('12 Rose Lane, Banjara Hills');
  await page.getByLabel('city', { exact: true }).fill('Hyderabad');
  await page.getByLabel('state', { exact: true }).fill('Telangana');
}

/** On phones the order summary is folded into a bar; open it to read or use it. */
export async function openSummary(page: Page) {
  if (!isMobile(page)) return;
  const toggle = page.getByRole('button', { name: /show order summary/ });
  if (await toggle.isVisible()) await toggle.click();
}

/** A team member with the reviews permission, created by the /reset test hook. */
export const E2E_ADMIN = { email: 'team@e2e.test', password: 'e2e-team-password-123' };

export function uniqueEmail(tag: string): string {
  return `${tag}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}@example.com`;
}

/** The e2e owner (super admin), set up by the /reset test hook. */
export const E2E_OWNER = { email: 'owner@e2e.test', password: 'e2e-owner-password-123' };
