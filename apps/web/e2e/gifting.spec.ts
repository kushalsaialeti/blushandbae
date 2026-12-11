/**
 * Phase 5: Gifting Studio. Section 13 checklist: build a classic box with 6 items, saving 12%,
 * note and ribbon → pay → the order holds the box contents and the note. (The admin order screen
 * arrives in Phase 7; until then the order's own view is what the team would read.)
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fillCheckout, isMobile, randomPhone, signUpShopper } from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const SIX = [
  'Pearl Drop Huggie Hoops',
  'Bunny Plush Bag Charm',
  'Satin Bow Claw Clips, Set of 3',
  'Mini Rose Perfume, 10 ml',
  'KitKat Mini Bouquet',
  'Teddy, 20 cm',
];

async function expectNoAxeViolations(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
  ).toEqual([]);
}

/** The live preview: the sidebar on desktop, the bottom sheet on phones. */
async function preview(page: Page) {
  if (isMobile(page)) {
    await tap(page.getByRole('button', { name: /view box/ }));
    return page.getByRole('dialog', { name: 'your box' });
  }
  return page.getByRole('complementary').filter({ has: page.locator('#box-preview-title') });
}

async function closePreview(page: Page) {
  if (isMobile(page)) await page.keyboard.press('Escape');
}

/**
 * Desktop: a real click. Phones: focus + keyboard, because the fixed box bar and tab bar sit over
 * the bottom of the screen where automatic scrolling parks the target (a shopper just scrolls).
 * It also proves every builder control works from the keyboard.
 */
async function tap(target: Locator) {
  const page = target.page();
  if (!isMobile(page)) {
    await target.click();
    return;
  }
  await target.focus();
  const role = await target.evaluate((el) =>
    el instanceof HTMLInputElement && el.type === 'radio' ? 'radio' : 'button',
  );
  await page.keyboard.press(role === 'radio' ? 'Space' : 'Enter');
}

const itemTile = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) });

test.describe('build a box', () => {
  test('classic box, 6 items, 12% saving, ribbon and note → paid order with the box and note', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await signUpShopper(page.request);
    await page.goto('/gifting/build');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('made personal');

    await tap(page.getByRole('radio', { name: /classic box/ }));
    await tap(page.getByRole('button', { name: 'next: fill it ♡' }).first());

    for (const name of SIX) {
      const tile = itemTile(page, name);
      await tap(tile);
      await expect(tile).toHaveAttribute('aria-pressed', 'true');
    }
    await expect(page.getByText('Your box is full. Remove one to swap.')).toBeVisible();
    // A seventh piece can't go in a full box.
    await expect(itemTile(page, 'Cherry Bow Keychain')).toBeDisabled();

    const box = await preview(page);
    await expect(box.getByText('6 / 6 filled')).toBeVisible();
    await expect(box.getByText('box complete ♡ ribbon tied')).toBeVisible();
    await expect(box.getByText('box bundle saving (12%)')).toBeVisible();
    await closePreview(page);

    await page
      .getByRole('button', { name: /^next: wrap/ })
      .first()
      .click();
    await page.getByRole('radio', { name: 'deep rose' }).check();
    await page.getByLabel('to', { exact: true }).fill('riya');
    await page.getByLabel('from', { exact: true }).fill('meher');
    await page.getByLabel('message').fill('happy 21st to my forever person');
    await tap(page.getByRole('button', { name: 'review my box' }));

    await expect(page.getByRole('heading', { name: /she's going to/ })).toBeVisible();
    await expect(
      page.getByText(/classic box · 6 items · deep rose ribbon · note for riya/),
    ).toBeVisible();
    await page
      .getByRole('button', { name: /^add box to bag · ₹/ })
      .first()
      .click();

    const drawer = page.getByRole('dialog', { name: /your bag/i });
    await expect(drawer.getByText('classic box')).toBeVisible();
    await expect(drawer.getByText('6 items · deep rose ribbon · note for riya')).toBeVisible();
    await drawer.getByRole('link', { name: 'checkout securely' }).click();

    await expect(page).toHaveURL(/\/checkout$/);
    await fillCheckout(page, randomPhone());
    await page.getByRole('button', { name: /^pay ₹/ }).click();
    // The 12% saving rounds down to the paisa, so the amount can have paise.
    await page.getByRole('button', { name: /^pay ₹[\d,.]+ \(test\)$/ }).click();

    await expect(page).toHaveURL(/\/orders\/BB\d+\/success\?t=/, { timeout: 30_000 });
    await expect(page.getByText(/Payment received and your order is confirmed/)).toBeVisible();
    await expect(page.getByText('classic box')).toBeVisible();
    await expect(page.getByText('happy 21st to my forever person')).toBeVisible();
    await expect(page.getByText(/box saving/)).toBeVisible();

    // The order itself holds the box, every piece in it and the note.
    const url = new URL(page.url());
    const number = url.pathname.split('/')[2] ?? '';
    const res = await page.request.get(
      `/api/orders/${number}?t=${url.searchParams.get('t') ?? ''}`,
    );
    const { order } = (await res.json()) as {
      order: {
        status: string;
        full: {
          boxes: {
            boxName: string;
            wrapName: string;
            noteTo: string;
            noteFrom: string;
            noteMessage: string;
            saving: number;
            items: { productName: string }[];
          }[];
        };
      };
    };
    expect(order.status).toBe('confirmed');
    expect(order.full.boxes).toHaveLength(1);
    const [built] = order.full.boxes;
    expect(built).toMatchObject({
      boxName: 'classic box',
      wrapName: 'deep rose',
      noteTo: 'riya',
      noteFrom: 'meher',
      noteMessage: 'happy 21st to my forever person',
    });
    expect(built?.items.map((i) => i.productName).sort()).toEqual([...SIX].sort());
    expect(built?.saving).toBeGreaterThan(0);
  });

  test('the steps show the current choice and the box draft survives a reload', async ({
    page,
  }) => {
    await page.goto('/gifting/build');
    await tap(page.getByRole('radio', { name: /mini box/ }));
    await tap(page.getByRole('button', { name: 'next: fill it ♡' }).first());
    await tap(itemTile(page, 'KitKat Mini Bouquet'));
    await page.reload();
    await expect(itemTile(page, 'KitKat Mini Bouquet')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText(/2 slots left in your mini box/)).toBeVisible();
  });

  test('the builder has no WCAG 2.2 AA violations', async ({ page }) => {
    await page.goto('/gifting/build');
    await tap(page.getByRole('radio', { name: /grand box/ }));
    await tap(page.getByRole('button', { name: 'next: fill it ♡' }).first());
    await tap(itemTile(page, 'Teddy, 20 cm'));
    await expectNoAxeViolations(page);
  });
});

test.describe('ready bundles', () => {
  test('filter by occasion and add a bundle to the bag', async ({ page }) => {
    await page.goto('/gifting');
    await expect(page.getByRole('link', { name: 'ready bundles' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('article')).toHaveCount(5);
    await page.getByRole('link', { name: 'anniversary' }).click();
    await expect(page).toHaveURL(/occasion=anniversary/);
    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(page.getByText('heart locket · chocolates')).toBeVisible();
    await expect(page.getByText('you save ₹148')).toBeVisible();
    await page.getByRole('button', { name: /^add to bag\s*:\s*Little Love$/ }).click();
    await expect(
      page.getByRole('dialog', { name: /your bag/i }).getByText('Little Love'),
    ).toBeVisible();
  });

  test('has no WCAG 2.2 AA violations', async ({ page }) => {
    await page.goto('/gifting');
    await expectNoAxeViolations(page);
  });
});

test.describe('gift finder', () => {
  test('three questions, then picks that go straight into a box', async ({ page }) => {
    await page.goto('/gifting/finder');
    await expect(page.getByText('question 1 of 3')).toBeVisible();
    await page.getByRole('button', { name: 'birthday' }).click();
    await expect(page.getByText('question 2 of 3')).toBeVisible();
    await page.getByRole('button', { name: 'coquette' }).click();
    await page.getByRole('button', { name: 'under ₹999' }).click();
    await expect(page.getByRole('heading', { name: /we found/ })).toBeVisible();
    await expect(page.getByText('birthday · coquette · under ₹999')).toBeVisible();
    await page.getByRole('button', { name: 'put these in a box' }).click();

    await expect(page).toHaveURL(/\/gifting\/build$/);
    await expect(
      page.getByRole('main').getByRole('listitem').getByRole('button', { pressed: true }),
    ).toHaveCount(3);
    await expect(page.getByText(/0 slots left in your mini box|Your box is full/)).toBeVisible();
  });

  test('start again clears the answers', async ({ page }) => {
    await page.goto('/gifting/finder');
    await page.getByRole('button', { name: 'anniversary' }).click();
    await page.getByRole('button', { name: 'old money' }).click();
    await page.getByRole('button', { name: '₹2,000+' }).click();
    await page.getByRole('button', { name: 'start again' }).click();
    await expect(page.getByText('question 1 of 3')).toBeVisible();
  });

  test('has no WCAG 2.2 AA violations', async ({ page }) => {
    await page.goto('/gifting/finder');
    await expectNoAxeViolations(page);
  });
});
