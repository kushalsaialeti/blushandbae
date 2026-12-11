/**
 * Phase 3 storefront flows against the seeded demo catalogue (the e2e API seeds its own
 * embedded database before starting; see playwright.config.ts).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { signUpShopper } from './helpers';

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1440) < 1024;

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoAxeViolations(page: Page) {
  // Scroll-driven reveals keep below-the-fold sections transparent until scrolled to, which axe
  // reads as low contrast. Reduced motion shows them as they finally render.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    results.violations.map(
      (v) =>
        `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} (${n.failureSummary ?? ''})`).join(' | ')}`,
    ),
  ).toEqual([]);
}

async function internalHrefs(page: Page): Promise<string[]> {
  const hrefs = await page
    .locator('a[href^="/"]')
    .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  return [...new Set(hrefs)];
}

test.describe('home', () => {
  test('renders the hero and the home sections, with one h1', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('all in one place');
    for (const id of ['new-title', 'trending-title', 'bae-list-title']) {
      await expect(page.locator(`#${id}`)).toBeAttached();
    }
    await expect(
      page
        .getByText(/free shipping above ₹799/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
  });

  test('links only to pages that exist', async ({ page, request }) => {
    test.skip(isMobile(page), 'same links on both layouts; checked once');
    test.setTimeout(120_000);
    await page.goto('/');
    const hrefs = await internalHrefs(page);
    // One request per distinct path (query strings render the same page).
    const paths = [...new Set(hrefs.map((h) => h.split(/[?#]/)[0] ?? h))];
    for (const path of paths) {
      const res = await request.get(path);
      expect(res.status(), path).toBeLessThan(400);
    }
  });

  test('has no WCAG 2.2 AA violations', async ({ page }) => {
    await page.goto('/');
    await expectNoAxeViolations(page);
  });
});

test.describe('browse', () => {
  test('shop all lists products and sorts by price', async ({ page }) => {
    await page.goto('/shop?sort=price_asc');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/^showing \d+ of \d+ results$/)).toBeAttached();
    const prices = await page.locator('main article .price').evaluateAll((els) =>
      els
        // The selling price is the first ₹ amount (an MRP may follow it, struck through).
        .map((e) => Number(/₹([\d,]+)/.exec(e.textContent)?.[1]?.replace(/,/g, '') ?? 0))
        .filter((n) => n > 0),
    );
    expect(prices.length).toBeGreaterThan(3);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  test('a category page shows only its products', async ({ page }) => {
    await page.goto('/shop/tumblers');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('tumblers');
    await expect(
      page.getByRole('article').filter({ hasText: 'Personalised Name Tumbler' }),
    ).toBeVisible();
    await expect(page.getByRole('article').filter({ hasText: 'Bunny Plush' })).toHaveCount(0);
  });

  test('a collection page shows its edit', async ({ page }) => {
    await page.goto('/collections/under-499');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('article').first()).toBeVisible();
  });

  test('an unknown category is an on-brand 404', async ({ page }) => {
    const res = await page.goto('/shop/not-a-category');
    expect(res?.status()).toBe(404);
  });

  test('the listing has no WCAG 2.2 AA violations', async ({ page }) => {
    await page.goto('/shop/jewellery');
    await expectNoAxeViolations(page);
  });
});

test.describe('search', () => {
  test('the search panel suggests products after 2 characters and opens them', async ({ page }) => {
    test.skip(isMobile(page), 'desktop header search pill');
    await page.goto('/');
    await page
      .getByRole('button', { name: /search/ })
      .first()
      .click();
    const box = page.getByRole('combobox', { name: 'Search products and categories' });
    await box.fill('tumb');
    const option = page.getByRole('option', { name: /personalised name tumbler/i });
    await expect(option).toBeVisible();
    await box.press('ArrowDown');
    await expect(box).toHaveAttribute('aria-activedescendant', /.+/);
    await option.click();
    await expect(page).toHaveURL(/\/products\/personalised-name-tumbler-600ml/);
  });

  test('results echo the query, and an empty search offers suggestions', async ({ page }) => {
    await page.goto('/search?q=tumbler');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('tumbler');
    await expect(page.getByRole('article').first()).toBeVisible();
    await page.goto('/search?q=zzqqxx');
    await expect(page.getByRole('heading', { name: 'try' })).toBeVisible();
  });
});

test.describe('product detail', () => {
  const TUMBLER = '/products/personalised-name-tumbler-600ml';

  test('variants, personalisation and add to bag', async ({ page }) => {
    await page.goto(TUMBLER);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      /personalised name tumbler/i,
    );
    const colours = page.getByRole('radiogroup', { name: 'Colour' });
    await colours.getByRole('radio', { name: 'sky blue' }).click();
    await expect(colours.getByRole('radio', { name: 'sky blue' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    const add = page.getByRole('button', { name: /^add to bag/ }).first();
    // The name is required before adding.
    await add.click();
    await expect(page.getByRole('alert').first()).toBeVisible();

    await page.getByRole('textbox', { name: /add her name/i }).fill('ananya');
    await add.click();
    const bag = page.getByRole('dialog', { name: /your bag/i });
    await expect(bag.getByText('Personalised Name Tumbler, 600 ml')).toBeVisible();
    await expect(bag.getByText(/sky blue · “ananya”/)).toBeVisible();
    await expect(bag.getByRole('link', { name: 'checkout securely' })).toHaveAttribute(
      'href',
      '/checkout',
    );
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /^Bag, 1 item/ })).toBeVisible();
  });

  test('checks delivery and COD for a pincode', async ({ page }) => {
    await page.goto(TUMBLER);
    await page.getByRole('textbox', { name: 'Pincode' }).fill('110001');
    await page.getByRole('button', { name: 'check', exact: true }).click();
    await expect(page.getByText(/^delivery by .+ to 110001$/)).toBeVisible();

    await page.getByRole('textbox', { name: 'Pincode' }).fill('12');
    await page.getByRole('button', { name: 'check', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Pincode' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  test('has no WCAG 2.2 AA violations', async ({ page }) => {
    await page.goto(TUMBLER);
    await expectNoAxeViolations(page);
  });
});

test.describe('wishlist', () => {
  test('a guest is asked to sign in, and a heart tap leads there', async ({ page }) => {
    await page.goto('/wishlist');
    await expect(page.getByText(/sign in to see your/)).toBeVisible();
    await page.goto('/products/bunny-plush-bag-charm');
    await page.getByRole('button', { name: 'Save Bunny Plush Bag Charm to wishlist' }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fproducts%2Fbunny-plush-bag-charm$/);
  });
});

test.describe('wishlist (signed in)', () => {
  test.beforeEach(async ({ page }) => {
    await signUpShopper(page.request, 'wish');
  });

  test('is empty at first, fills from a product page and moves items to the bag', async ({
    page,
  }) => {
    await page.goto('/wishlist');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('wishlist');
    await expect(page.getByText('nothing saved')).toBeVisible();

    await page.goto('/products/bunny-plush-bag-charm');
    const heart = page.getByRole('button', { name: 'Save Bunny Plush Bag Charm to wishlist' });
    await heart.click();
    await expect(
      page.getByRole('button', { name: 'Remove Bunny Plush Bag Charm from wishlist' }),
    ).toHaveAttribute('aria-pressed', 'true');

    await page.goto('/wishlist');
    await expect(page.getByText('1 saved piece')).toBeVisible();
    await page.getByRole('button', { name: 'Move Bunny Plush Bag Charm to bag' }).click();
    const bag = page.getByRole('dialog', { name: /your bag/i });
    await expect(bag.getByText('Bunny Plush Bag Charm')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText('nothing saved')).toBeVisible();
  });

  test('products that need a choice link to their page instead', async ({ page }) => {
    await page.goto('/products/personalised-name-tumbler-600ml');
    await page
      .getByRole('button', { name: /^Save Personalised Name Tumbler.* to wishlist$/ })
      .click();
    await page.goto('/wishlist');
    await page.getByRole('link', { name: /^Choose options for Personalised Name Tumbler/ }).click();
    await expect(page).toHaveURL(/\/products\/personalised-name-tumbler-600ml/);
  });

  test('has no WCAG 2.2 AA violations', async ({ page }) => {
    await page.goto('/wishlist');
    await expect(page.getByText('nothing saved')).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('brand and policy pages', () => {
  test('shipping and COD state the live checkout rules', async ({ page }) => {
    await page.goto('/policies/shipping');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('shipping');
    await expect(page.getByText(/Shipping is free on orders of ₹799 or more/)).toBeVisible();
    await page.goto('/policies/cod');
    await expect(page.getByText(/between ₹299 and ₹3,000/)).toBeVisible();
    await expect(page.getByText('A cash-on-delivery fee of ₹39 is added.')).toBeVisible();
  });

  test('a policy without owner text has no page', async ({ page }) => {
    const res = await page.goto('/policies/privacy');
    expect(res?.status()).toBe(404);
    expect((await page.goto('/policies/faq'))?.status()).toBe(404);
  });

  test('about and contact', async ({ page }) => {
    await page.goto('/about');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('story');
    await page.goto('/contact');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('come say');
    await expect(page.getByRole('link', { name: /open instagram/ })).toHaveAttribute(
      'href',
      /instagram\.com/,
    );
    await expect(page.getByRole('link', { name: 'shipping' }).first()).toBeVisible();
  });

  for (const path of ['/about', '/contact', '/policies/cod']) {
    test(`${path} has no WCAG 2.2 AA violations`, async ({ page }) => {
      await page.goto(path);
      await expectNoAxeViolations(page);
    });
  }
});

test.describe('keyboard and reduced motion', () => {
  test('skip link moves focus to the main content', async ({ page }) => {
    await page.goto('/shop');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'skip to content' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
  });

  test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('home animations become short fades and the marquee stops', async ({ page }) => {
      await page.goto('/');
      const result = await page.evaluate(() => {
        const track = document.querySelector('.ann .track');
        const btn = document.querySelector('.btn') ?? document.body;
        return {
          marquee: track ? getComputedStyle(track).animationName : 'none',
          transition: getComputedStyle(btn).transitionDuration,
        };
      });
      expect(result.marquee).toBe('none');
      expect(result.transition.split(',').every((d) => d.trim() === '0.12s')).toBe(true);
    });
  });
});
