/**
 * Storefront integration (content studio, Phase 6): the draft preview is for signed-in admins
 * only and may be framed only by the admin; a saved draft never reaches the shop; the builder's
 * preview shows unsaved edits live and a click in it opens that section; the preview renders the
 * same page as the shop; collection landing sections show on their collection page. Runs in the
 * serial project (it changes shop-wide content).
 */
import AxeBuilder from '@axe-core/playwright';
import { DEFAULT_CONTENT, newSection, type AdminCollection } from '@bb/shared';
import {
  expect,
  request as pwRequest,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { E2E_OWNER, hook, WRITE } from './helpers';

test.describe.configure({ mode: 'serial' });

const save = async (path: string, body: Buffer) => {
  await writeFile(path, body);
  return path;
};

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function ownerApi(baseURL: string | undefined): Promise<APIRequestContext> {
  const ctx = await pwRequest.newContext({ baseURL: baseURL ?? undefined });
  const res = await ctx.post('/api/admin/auth/login', { headers: WRITE, data: E2E_OWNER });
  expect(res.status()).toBe(200);
  return ctx;
}

async function signInAdmin(page: Page) {
  await page.goto('/admin/login');
  await page.getByLabel('email').fill(E2E_OWNER.email);
  await page.getByLabel('password', { exact: true }).fill(E2E_OWNER.password);
  await page.getByRole('button', { name: 'sign in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

async function draftRev(api: APIRequestContext): Promise<number> {
  const body = (await (await api.get('/api/admin/content')).json()) as {
    blocks: { home: { draftRev: number } };
  };
  return body.blocks.home.draftRev;
}

async function saveHomeDraft(api: APIRequestContext, home: typeof DEFAULT_CONTENT.home) {
  const res = await api.put('/api/admin/content/home/draft', {
    headers: WRITE,
    data: { draftRev: await draftRev(api), data: home },
  });
  expect(res.status(), await res.text()).toBe(200);
}

const withHeroWord = (word: string) => {
  const home = structuredClone(DEFAULT_CONTENT.home);
  const hero = home.sections[0];
  if (hero?.type === 'hero') hero.props.script = word;
  return home;
};

test.beforeAll(async ({ request }) => {
  await hook(request, '/content/reset');
});

test.afterAll(async ({ request }) => {
  await hook(request, '/content/reset');
});

test('the preview is for signed-in admins, and only the admin may frame it', async ({
  page,
  request,
}) => {
  const preview = await request.get('/api/admin/preview/home');
  expect(preview.headers()['x-frame-options']).toBe('SAMEORIGIN');
  expect(preview.headers()['content-security-policy']).toContain("frame-ancestors 'self'");
  expect(preview.headers()['x-robots-tag']).toBe('noindex, nofollow');
  expect(preview.headers()['cache-control']).toContain('no-store');
  const shop = await request.get('/');
  expect(shop.headers()['x-frame-options']).toBe('DENY');
  expect(shop.headers()['content-security-policy']).toContain("frame-ancestors 'none'");

  await page.goto('/api/admin/preview/home');
  await expect(page.getByRole('heading', { level: 1, name: 'draft preview' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'admin sign in' })).toBeVisible();
  await expect(page.locator('[data-section]')).toHaveCount(0);
});

test('a saved draft shows in the preview but never on the shop', async ({ page, baseURL }) => {
  const owner = await ownerApi(baseURL);
  const word = `drafty${randomUUID().slice(0, 6)}`;
  await saveHomeDraft(owner, withHeroWord(word));

  const anon = await pwRequest.newContext({ baseURL: baseURL ?? undefined });
  expect(await (await anon.get('/')).text()).not.toContain(word);
  expect(await (await anon.get('/api/admin/preview/home')).text()).not.toContain(word);
  expect(JSON.stringify(await (await anon.get('/api/content')).json())).not.toContain(word);
  await anon.dispose();

  await signInAdmin(page);
  await page.goto('/api/admin/preview/home');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(word);
  await expect(page.getByText(/^Preview: shoppers/)).toContainText('until they’re published');
  await owner.dispose();
});

test('the preview renders the same page as the shop', async ({ page, request }) => {
  test.setTimeout(120_000);
  await hook(request, '/content/reset');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAdmin(page);

  const sectionsOf = async (path: string) => {
    await page.goto(path);
    await expect(page.locator('[data-section="hero"]')).toBeVisible();
    return page
      .locator('[data-section]')
      .evaluateAll((els) =>
        els.map((e) => [e.getAttribute('data-section'), (e as HTMLElement).innerText.trim()]),
      );
  };
  const live = await sectionsOf('/');
  const preview = await sectionsOf('/api/admin/preview/home');
  expect(preview.map(([id]) => id)).toEqual(live.map(([id]) => id));
  expect(preview).toEqual(live);

  // The hero looks the same, pixel for pixel.
  const shot = async (path: string) => {
    await page.goto(path, { waitUntil: 'load' });
    const hero = page.locator('[data-section="hero"] section').first();
    await expect(hero).toBeVisible();
    await page.evaluate(async () => {
      await document.fonts.ready;
      return true;
    });
    // Only the page itself: not the preview's own bar or the dev server's badge.
    await page.addStyleTag({
      content: '[data-preview-bar], nextjs-portal { display: none !important; }',
    });
    return hero.screenshot({ animations: 'disabled', timeout: 15_000 });
  };
  const previewShot = await shot('/api/admin/preview/home');
  const liveShot = await shot('/');
  if (!previewShot.equals(liveShot)) {
    await test.info().attach('preview-hero', {
      path: await save(test.info().outputPath('preview-hero.png'), previewShot),
      contentType: 'image/png',
    });
    await test.info().attach('live-hero', {
      path: await save(test.info().outputPath('live-hero.png'), liveShot),
      contentType: 'image/png',
    });
  }
  // Same size, and all but a sliver of pixels the same (anti-aliasing may differ by a shade).
  const diff = await page.evaluate(
    async ([a, b]) => {
      const load = async (b64: string) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = new OffscreenCanvas(bmp.width, bmp.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no canvas');
        ctx.drawImage(bmp, 0, 0);
        return {
          w: bmp.width,
          h: bmp.height,
          px: ctx.getImageData(0, 0, bmp.width, bmp.height).data,
        };
      };
      const [x, y] = [await load(a), await load(b)];
      if (x.w !== y.w || Math.abs(x.h - y.h) > 1) return { sameSize: false, share: 1 };
      let off = 0;
      const n = Math.min(x.px.length, y.px.length);
      for (let i = 0; i < n; i += 4) {
        const d =
          Math.abs((x.px[i] ?? 0) - (y.px[i] ?? 0)) +
          Math.abs((x.px[i + 1] ?? 0) - (y.px[i + 1] ?? 0)) +
          Math.abs((x.px[i + 2] ?? 0) - (y.px[i + 2] ?? 0));
        if (d > 48) off++;
      }
      return { sameSize: true, share: off / (n / 4) };
    },
    [previewShot.toString('base64'), liveShot.toString('base64')] as const,
  );
  expect(diff.sameSize).toBe(true);
  expect(diff.share).toBeLessThan(0.01);
});

test('the builder preview shows unsaved edits, and a click there opens the section', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAdmin(page);
  await page.goto('/admin/content/home');
  await page.getByRole('button', { name: 'preview', exact: true }).click();
  const frame = page.frameLocator('iframe[title="Draft preview of the page"]');
  await expect(frame.locator('[data-section="hero"]')).toBeVisible();

  await page.getByRole('button', { name: 'Edit hero', exact: true }).click();
  await page.locator('#content-sections-0-props-script').fill('glows');
  // Not saved: the frame renders it from the unsaved draft.
  await expect(frame.getByRole('heading', { level: 1 })).toContainText('glows', {
    timeout: 10_000,
  });
  // The open section is outlined in the frame.
  await expect(frame.locator('[data-section="hero"] [data-preview-selected]')).toHaveCount(1);

  // A click on a section in the preview opens its form.
  await frame.locator('[data-section="newsletter"] h2').click();
  await expect(page.getByRole('heading', { level: 2, name: /^the bae list/ })).toBeVisible();
  // Links in the preview don't navigate away from the draft.
  await frame
    .getByRole('link', { name: /shop new in/ })
    .first()
    .click();
  await expect(frame.locator('[data-section="hero"]')).toBeVisible();

  const r = await new AxeBuilder({ page }).withTags(TAGS).exclude('iframe').analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
});

test('collection landing sections show on the collection page', async ({
  page,
  browser,
  baseURL,
}) => {
  const owner = await ownerApi(baseURL);
  const list = (await (await owner.get('/api/admin/collections')).json()) as {
    collections: AdminCollection[];
  };
  const col = list.collections.find((c) => c.showing);
  if (!col) throw new Error('no showing collection');

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signInAdmin(page);
    await page.goto('/admin/collections');
    await page.getByRole('link', { name: `landing page for ${col.title}` }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: `${col.title}: landing page` }),
      // The dev server compiles a page on its first visit.
    ).toBeVisible({ timeout: 30_000 });

    await page.getByRole('button', { name: 'add a section' }).click();
    const dialog = page.getByRole('dialog', { name: 'add a section' });
    // The page has its own heading and products: home-only sections aren't offered.
    await expect(dialog.getByRole('button', { name: /^hero/ })).toHaveCount(0);
    await dialog.getByRole('button', { name: /^split banner/ }).click();
    const inspector = page.getByRole('region', { name: /^split banner/ });
    await inspector.getByLabel('script word', { exact: true }).fill('landing');
    await page.getByRole('button', { name: 'save', exact: true }).click();
    await expect(page.getByText('Saved. It’s live on the collection page now.')).toBeVisible();

    const shopper = await browser.newContext({ baseURL: baseURL ?? undefined });
    const shop = await shopper.newPage();
    await expect(async () => {
      await shop.goto(`/collections/${col.slug}`);
      await expect(shop.getByRole('heading', { level: 2, name: 'the landing edit' })).toBeVisible();
    }).toPass({ timeout: 15_000, intervals: [500, 1000, 2000] });
    // Between the collection's heading and its products.
    const order = await shop
      .locator('h1, h2')
      .evaluateAll((els) => els.map((e) => e.textContent.trim()));
    const at = (t: string) => order.findIndex((x) => x.includes(t));
    expect(at('the landing edit')).toBeGreaterThan(0);
    expect(at('the landing edit')).toBeLessThan(at('shop the edit'));
    await shopper.close();
  } finally {
    const res = await owner.put(`/api/admin/collections/${col.id}/landing`, {
      headers: WRITE,
      data: { sections: [] },
    });
    expect(res.status()).toBe(200);
    await owner.post('/api/admin/storefront-refresh', {
      headers: WRITE,
      data: { tags: [`collection:${col.slug}`] },
    });
    await owner.dispose();
  }
});

test('the landing API refuses home-only sections', async ({ baseURL }) => {
  const owner = await ownerApi(baseURL);
  const list = (await (await owner.get('/api/admin/collections')).json()) as {
    collections: AdminCollection[];
  };
  const col = list.collections[0];
  if (!col) throw new Error('no collections');
  const res = await owner.put(`/api/admin/collections/${col.id}/landing`, {
    headers: WRITE,
    data: { sections: [newSection('hero', 'hero')] },
  });
  expect(res.status()).toBe(400);
  await owner.dispose();
});
