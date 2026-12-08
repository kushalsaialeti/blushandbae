/**
 * Content studio, Phase 4: catalogue management. The products list filters, quick-edits and
 * changes several products at once (with a preview); the editor saves a short description,
 * specifications and hand-picked products, and the product page shows them; a sub-category is
 * made and put in order, and its parent's page links to it; a rule collection previews its
 * matches and fills itself. Every screen passes axe. Runs in the serial project and removes
 * what it makes.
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

interface Category {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
}

let owner: APIRequestContext;
let parent: Category;
const ids: { one: string; two: string } = { one: '', two: '' };

async function json<T>(res: Promise<{ json: () => Promise<unknown> }>): Promise<T> {
  return (await (await res).json()) as T;
}

/** Removes what an earlier (possibly failed) run left behind. */
async function cleanUp() {
  const left = await json<{ items: { id: string }[] }>(
    owner.get('/api/admin/products?q=e2e-cat&limit=50'),
  );
  for (const p of left.items) {
    await owner.delete(`/api/admin/products/${p.id}/permanent`, { headers: WRITE });
  }
  const cols = await json<{ collections: { id: string; slug: string }[] }>(
    owner.get('/api/admin/collections'),
  );
  for (const c of cols.collections.filter((x) => x.slug.startsWith('e2e-cat'))) {
    await owner.delete(`/api/admin/collections/${c.id}`, { headers: WRITE });
  }
  const cats = await json<{ categories: Category[] }>(owner.get('/api/admin/categories'));
  for (const c of cats.categories.filter((x) => x.slug.startsWith('e2e-cat'))) {
    await owner.delete(`/api/admin/categories/${c.id}`, { headers: WRITE });
  }
}

async function makeProduct(slug: string, name: string, price: number) {
  const res = await owner.post('/api/admin/products', {
    headers: WRITE,
    data: {
      name,
      slug,
      description: 'A small piece made for the catalogue tests.',
      categoryId: parent.id,
      tags: ['e2e-cat'],
      status: 'active',
      variants: [{ name: 'one', sku: slug.toUpperCase(), price, mrp: price, stock: 5 }],
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { product: { id: string } }).product.id;
}

test.beforeAll(async ({ baseURL }) => {
  owner = await pwRequest.newContext({ baseURL: baseURL ?? undefined });
  expect(
    (await owner.post('/api/admin/auth/login', { headers: WRITE, data: E2E_OWNER })).status(),
  ).toBe(200);
  await cleanUp();
  const cats = await json<{ categories: Category[] }>(owner.get('/api/admin/categories'));
  const top = cats.categories.find((c) => c.parentId === null);
  if (!top) throw new Error('no categories seeded');
  parent = top;
  ids.one = await makeProduct('e2e-cat-one', 'E2E cat one', 499_00);
  ids.two = await makeProduct('e2e-cat-two', 'E2E cat two', 299_00);
});

test.afterAll(async () => {
  await cleanUp();
  await owner.post('/api/admin/storefront-refresh', {
    headers: WRITE,
    data: { areas: ['catalog'] },
  });
  await owner.dispose();
});

async function signIn(page: Page) {
  await page.goto('/admin/login');
  await page.getByLabel('email').fill(E2E_OWNER.email);
  await page.getByLabel('password', { exact: true }).fill(E2E_OWNER.password);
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

test('products list: filter, quick edit, and a bulk change with a preview', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/products?tag=e2e-cat');
  const table = page.getByRole('table', { name: 'Products' });
  await expect(table.getByRole('link', { name: 'E2E cat one', exact: true })).toBeVisible();
  await expect(table.getByRole('link', { name: 'E2E cat two', exact: true })).toBeVisible();
  await expect(page.getByText('2 products', { exact: true })).toBeVisible();
  await noAxeViolations(page);

  await page.getByRole('button', { name: 'quick edit E2E cat one' }).click();
  const quick = page.getByRole('dialog', { name: 'quick edit: E2E cat one' });
  await quick.getByLabel('stock').fill('7');
  await noAxeViolations(page);
  await quick.getByRole('button', { name: 'save' }).click();
  await expect(quick).toBeHidden();
  await expect(
    table
      .getByRole('row', { name: /E2E cat one/ })
      .getByRole('cell')
      .nth(5),
  ).toHaveText('7');

  await page.getByLabel('select every product on this page').check();
  const bar = page.getByRole('region', { name: 'Change selected products' });
  await expect(bar.getByText('2 selected')).toBeVisible();
  await bar.getByRole('combobox', { name: 'action' }).click();
  await page.getByRole('option', { name: 'add a tag' }).click();
  await bar.getByLabel('tag').fill('e2e-cat-bulk');
  await bar.getByRole('button', { name: 'preview' }).click();
  const preview = page.getByRole('dialog', { name: 'add a tag' });
  await expect(preview.getByText('2 will change.')).toBeVisible();
  await noAxeViolations(page);
  await preview.getByRole('button', { name: 'apply to 2 products' }).click();
  await expect(preview).toBeHidden();

  await page.goto('/admin/products?tag=e2e-cat-bulk');
  await expect(page.getByText('2 products', { exact: true })).toBeVisible();
});

test('the editor saves a short description, details and picks; the shop shows them', async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`/admin/products/${ids.one}`);
  await expect(page.getByRole('heading', { name: /^completeness: \d+%$/ })).toBeVisible();
  await page.getByLabel('short description').fill('A tiny bow for the tests.');
  await page.getByRole('button', { name: 'add a detail' }).click();
  await page.getByLabel('detail 1 name').fill('material');
  await page.getByLabel('detail 1 value').fill('satin');
  await page.getByLabel('add to you may also like (type a name or SKU)').fill('E2E cat two');
  await page.getByRole('button', { name: '+ E2E cat two' }).click();
  await expect(page.getByRole('list', { name: 'Picked for you may also like' })).toContainText(
    'E2E cat two',
  );
  await noAxeViolations(page);
  await page.getByRole('button', { name: 'save changes' }).click();
  await expect(page.getByText('Saved. The shop shows changes within a minute.')).toBeVisible();

  await page.goto('/products/e2e-cat-one');
  await expect(page.getByText('A tiny bow for the tests.')).toBeVisible();
  await page.getByRole('button', { name: 'specifications' }).click();
  await expect(page.getByText('satin', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /E2E cat two/ }).first()).toBeVisible();
});

test('a sub-category is made and ordered, and its parent links to it', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/categories');
  await page.getByRole('button', { name: 'new category' }).click();
  const form = page.getByRole('dialog', { name: 'new category' });
  await form.getByLabel('name').fill('e2e cat sub');
  await form.getByLabel('slug').fill('e2e-cat-sub');
  await form.getByRole('combobox', { name: 'sits under' }).click();
  await page.getByRole('option', { name: parent.name, exact: true }).click();
  await form.getByRole('combobox', { name: 'icon' }).click();
  await page.getByRole('option', { name: 'gem' }).click();
  await noAxeViolations(page);
  await form.getByRole('button', { name: 'save' }).click();
  await expect(form).toBeHidden();
  const list = page.getByRole('list', { name: 'Categories, in shop order' });
  await expect(list.getByText(`under ${parent.name}`)).toBeVisible();

  // Last in the list: up one, then back down.
  await page.getByRole('button', { name: 'Move e2e cat sub up' }).click();
  await expect(page.getByText('Order saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Move e2e cat sub down' }).click();
  await expect(page.getByRole('button', { name: 'Move e2e cat sub down' })).toBeDisabled();
  await noAxeViolations(page);

  // A product moves in; the parent's page now links to the sub-category and lists it.
  const cats = await json<{ categories: Category[] }>(owner.get('/api/admin/categories'));
  const sub = cats.categories.find((c) => c.slug === 'e2e-cat-sub');
  const moved = await owner.post('/api/admin/products/bulk', {
    headers: WRITE,
    data: { ids: [ids.two], action: 'set-category', value: sub?.id, dryRun: false },
  });
  expect(moved.status()).toBe(200);
  await owner.post('/api/admin/storefront-refresh', {
    headers: WRITE,
    data: { areas: ['catalog'] },
  });
  await page.goto(`/shop/${parent.slug}`);
  await expect(
    page.getByRole('navigation', { name: `Inside ${parent.name}` }).getByRole('link', {
      name: 'e2e cat sub',
    }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /E2E cat two/ }).first()).toBeVisible();
});

test('a rule collection previews its matches and fills itself', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/collections');
  await page.getByRole('button', { name: 'new collection' }).click();
  const form = page.getByRole('dialog', { name: 'new collection' });
  await form.getByLabel('title').fill('e2e cat rule');
  await form.getByLabel('slug').fill('e2e-cat-rule');
  await form.getByRole('combobox', { name: 'pieces' }).click();
  await page.getByRole('option', { name: 'whatever matches rules' }).click();
  await form.getByLabel('with any of these tags').fill('e2e-cat');
  await form.getByRole('button', { name: 'show what matches' }).click();
  await expect(form.getByText('2 products match now.')).toBeVisible();
  await noAxeViolations(page);
  await form.getByRole('button', { name: 'save' }).click();
  await expect(form).toBeHidden();
  const row = page.getByRole('row', { name: /e2e cat rule/ });
  await expect(row).toContainText('by rules');
  await expect(row.getByRole('cell').nth(2)).toHaveText('2');

  await page.goto('/collections/e2e-cat-rule');
  await expect(page.getByRole('link', { name: /E2E cat one/ }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /E2E cat two/ }).first()).toBeVisible();
});
