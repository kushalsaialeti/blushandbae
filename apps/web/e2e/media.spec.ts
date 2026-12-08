/**
 * Content studio, Phase 3: the media library. A photo already used on the shop shows up in the
 * library with where it's used; a description, tags and a focal point are saved (the focal point
 * reaches the category at once); a file in use can't be deleted; the picker in an image field
 * offers library files; and the screens pass axe. Uploading itself needs real Cloudinary keys,
 * so it's covered by the API tests with a stand-in for Cloudinary. Runs in the serial project.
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
const HERO =
  'https://res.cloudinary.com/demo/image/upload/v1/blushandbae/categories/e2e-media-hero.jpg';

interface Category {
  id: string;
  name: string;
  slug: string;
  sort: number;
  isVisible: boolean;
  heroImage: string | null;
}

let owner: APIRequestContext;
let category: Category;

async function categories(): Promise<Category[]> {
  return ((await (await owner.get('/api/admin/categories')).json()) as { categories: Category[] })
    .categories;
}

async function setHero(heroImage: string | null) {
  const { id, name, slug, sort, isVisible } = category;
  const res = await owner.put(`/api/admin/categories/${id}`, {
    headers: WRITE,
    data: { name, slug, sort, isVisible, heroImage },
  });
  expect(res.status(), await res.text()).toBe(200);
}

test.beforeAll(async ({ baseURL }) => {
  owner = await pwRequest.newContext({ baseURL: baseURL ?? undefined });
  expect(
    (await owner.post('/api/admin/auth/login', { headers: WRITE, data: E2E_OWNER })).status(),
  ).toBe(200);
  const first = (await categories())[0];
  if (!first) throw new Error('no categories seeded');
  category = first;
  await setHero(HERO);
  // Start from a plain file, whatever an earlier run left (the library adds it on first look).
  const list = (await (await owner.get('/api/admin/media?q=e2e-media-hero')).json()) as {
    items: { id: string }[];
  };
  for (const a of list.items) {
    await owner.patch(`/api/admin/media/${a.id}`, {
      headers: WRITE,
      data: { alt: '', tags: [], focal: null },
    });
  }
  await setHero(HERO);
});

test.afterAll(async () => {
  await setHero(category.heroImage);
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

test('a photo in use is in the library; describing it and moving its focal point', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/admin/media');
  await expect(page.getByRole('heading', { level: 1, name: 'media library' })).toBeVisible();
  const card = page.getByRole('link', { name: /e2e-media-hero/ });
  await expect(card).toBeVisible();
  await expect(card.getByText('used in 1')).toBeVisible();
  await noAxeViolations(page);

  await card.click();
  await expect(page.getByRole('heading', { level: 1, name: 'e2e-media-hero' })).toBeVisible();
  const uses = page.getByRole('region', { name: 'where it’s used' });
  await expect(uses.getByRole('link', { name: category.name })).toBeVisible();
  // In use, so it can't be deleted.
  await expect(page.getByText('It can be deleted once nothing uses it')).toBeVisible();
  await expect(page.getByRole('button', { name: 'delete', exact: true })).toHaveCount(0);

  await page.getByLabel('description').fill('blush ribbon on a linen cloth');
  await page.getByLabel('tags').fill('Ribbon, linen');
  await page.getByLabel(/from the left/).fill('20');
  await page.getByLabel(/from the top/).fill('80');
  await page.getByRole('button', { name: 'save', exact: true }).click();
  await expect(page.getByText('Saved. Updated in 1 catalogue item.')).toBeVisible();
  await expect(page.getByLabel('tags')).toHaveValue('ribbon, linen');
  await noAxeViolations(page);

  // The category now carries the focal point with its link.
  const saved = (await categories()).find((c) => c.id === category.id);
  expect(saved?.heroImage).toBe(`${HERO}#fp=20,80`);

  // Search finds it by its description and its tags.
  await page.goto('/admin/media');
  await page.getByLabel('search the library').fill('linen');
  await expect(page.getByRole('link', { name: /linen cloth/ })).toBeVisible();
});

test('an image field can take a photo from the library', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/collections');
  await page.getByRole('button', { name: 'new collection' }).click();
  const form = page.getByRole('dialog', { name: 'new collection' });
  await form.getByRole('button', { name: 'choose from the library' }).click();
  const dialog = page.getByRole('dialog', { name: 'choose from the library' });
  await dialog.getByLabel('search the library').fill('ribbon');
  const tile = dialog.getByRole('button', { name: /linen cloth/ });
  await tile.click();
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByText('1 picked')).toBeVisible();
  await noAxeViolations(page);
  await dialog.getByRole('button', { name: 'use this photo' }).click();
  await expect(dialog).toBeHidden();
  await expect(form.getByRole('img', { name: 'hero image 1' })).toBeVisible();
});
