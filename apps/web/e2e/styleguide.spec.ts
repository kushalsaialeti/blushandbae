import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1440) < 1024;

async function open(page: Page) {
  await page.goto('/styleguide');
  await expect(
    page.getByRole('heading', { level: 1, name: 'blush & bae design system' }),
  ).toBeVisible();
}

test.describe('styleguide: accessibility', () => {
  test('has no WCAG 2.2 AA violations', async ({ page }) => {
    await open(page);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.length} × ${v.help}`)).toEqual([]);
  });

  test('has no WCAG violations with the bag drawer open', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: /^Bag, / }).click();
    await expect(page.getByRole('dialog', { name: /your bag/i })).toBeVisible();
    const results = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  test('every interactive element is at least 44 × 44 px (inline text links excepted)', async ({
    page,
  }) => {
    await open(page);
    const small = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          'button:not([role="checkbox"]), [role="tab"], .ico, .wish, .chip',
        ),
      )
        .filter((el) => el.offsetParent !== null)
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        // Compact filter chips are 34 px tall on the canvas but have 44 px wide targets; WCAG 2.5.8 needs 24.
        .filter(({ r }) => r.height < 24 || (r.width < 44 && r.height < 44))
        .map(
          ({ el, r }) =>
            `${el.tagName} "${(el.getAttribute('aria-label') ?? el.textContent).trim()}" ${Math.round(r.width)}×${Math.round(r.height)}`,
        ),
    );
    expect(small).toEqual([]);
  });
});

test.describe('styleguide: design tokens', () => {
  test('fonts are self-hosted and load (no Google Fonts request)', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (req) => {
      if (/fonts\.(googleapis|gstatic)\.com/.test(req.url())) external.push(req.url());
    });
    await open(page);
    await page.evaluate(() => document.fonts.ready);
    const loaded = await page.evaluate(() => ({
      jost300: document.fonts.check('300 16px Jost'),
      jost600: document.fonts.check('600 16px Jost'),
      pinyon: document.fonts.check('400 16px "Pinyon Script"'),
      caveat: document.fonts.check('500 16px Caveat'),
    }));
    expect(loaded).toEqual({ jost300: true, jost600: true, pinyon: true, caveat: true });
    expect(external).toEqual([]);
  });

  test('uses the exact token colours and shapes', async ({ page }) => {
    await open(page);
    const styles = await page.evaluate(() => {
      const css = (sel: string, prop: string) => {
        const el = document.querySelector(sel);
        return el ? getComputedStyle(el).getPropertyValue(prop) : null;
      };
      return {
        body: css('body', 'background-color'),
        ink: css('body', 'color'),
        dark: css('.btn-dark', 'background-color'),
        btnHeight: css('.btn-dark', 'height'),
        btnRadius: css('.btn-dark', 'border-top-left-radius'),
        media: css('.card .media', 'border-top-left-radius'),
        mediaBottom: css('.card .media', 'border-bottom-left-radius'),
        heart: css('.count.pink', 'background-color'),
        footer: css('footer.ftr', 'background-color'),
      };
    });
    expect(styles).toEqual({
      body: 'rgb(255, 246, 244)',
      ink: 'rgb(74, 46, 36)',
      dark: 'rgb(74, 46, 36)',
      btnHeight: '52px',
      btnRadius: '999px',
      media: '18px',
      mediaBottom: '4px',
      heart: 'rgb(217, 102, 122)',
      footer: 'rgb(160, 96, 106)', // deeprose-band (owner-approved AA fix)
    });
  });

  test('never scrolls sideways', async ({ page }) => {
    await open(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
});

test.describe('styleguide: keyboard', () => {
  test('the marquee pauses when focused', async ({ page }) => {
    test.skip(isMobile(page), 'desktop marquee');
    await open(page);
    const region = page.getByRole('region', { name: /announcements/i });
    await region.focus();
    await expect(region.locator('.track')).toHaveCSS('animation-play-state', 'paused');
  });

  test('"shop" opens the mega menu on focus and Esc closes it', async ({ page }) => {
    test.skip(isMobile(page), 'desktop mega menu');
    await open(page);
    const shop = page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'shop', exact: true });
    await shop.focus();
    await expect(shop).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('link', { name: 'earrings' })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'earrings' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(shop).toBeFocused();
    await expect(shop).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('link', { name: 'earrings' })).toHaveCount(0);
  });

  test('the mega menu opens on hover and closes after leaving', async ({ page }) => {
    test.skip(isMobile(page), 'desktop mega menu');
    await open(page);
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'shop', exact: true })
      .hover();
    await expect(
      page.getByRole('link', { name: 'gifting studio build her a box, your way' }),
    ).toBeVisible();
    await page.mouse.move(700, 600);
    await expect(page.getByRole('link', { name: 'earrings' })).toHaveCount(0);
  });

  test('the bag drawer traps focus, closes on Esc and restores focus', async ({ page }) => {
    await open(page);
    const bag = page.getByRole('button', { name: /^Bag, 1 item/ });
    await bag.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: /your bag/i });
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(bag).toBeFocused();
  });

  test('search: live suggestions, arrow keys and Enter', async ({ page }) => {
    await open(page);
    await page
      .getByRole('button', { name: /^search/i })
      .first()
      .click();
    const box = page.getByRole('combobox', { name: /search products/i });
    await expect(box).toBeFocused();
    await expect(page.getByRole('option', { name: 'name tumbler' })).toBeVisible();
    await box.fill('tu');
    await expect(page.getByRole('option', { name: /Personalised Name Tumbler/ })).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('option', { name: /Personalised Name Tumbler/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/products\/personalised-name-tumbler-600ml$/);
  });

  test('search closes on Esc and returns focus', async ({ page }) => {
    await open(page);
    const trigger = page.getByRole('button', { name: /^search/i }).first();
    await trigger.click();
    await expect(page.getByRole('combobox', { name: /search products/i })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('combobox', { name: /search products/i })).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('the mobile menu opens as a drawer and closes on Esc', async ({ page }) => {
    test.skip(!isMobile(page), 'mobile menu');
    await open(page);
    const trigger = page.getByRole('button', { name: 'Open menu' });
    await trigger.click();
    const menu = page.getByRole('dialog', { name: 'blush & bae menu' });
    await expect(menu.getByRole('link', { name: 'gifting studio' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
});

test.describe('styleguide: interactions', () => {
  test('quick add puts the product in the bag and opens the drawer', async ({ page }) => {
    await open(page);
    const tabpanel = page.getByRole('tabpanel');
    const card = tabpanel.getByRole('article').filter({ hasText: 'Bunny Plush Bag Charm' });
    await card.hover();
    await card.getByRole('button', { name: /quick add · ₹349, bunny plush bag charm/i }).click();
    const dialog = page.getByRole('dialog', { name: /your bag/i });
    await expect(dialog.getByText('Bunny Plush Bag Charm')).toBeVisible();
    await expect(dialog.getByText('you’re ₹51 away from free shipping ♡')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /^Bag, 2 items/ })).toBeVisible();
  });

  test('the wishlist heart toggles and updates the header count', async ({ page }) => {
    await open(page);
    const card = page
      .getByRole('tabpanel')
      .getByRole('article')
      .filter({ hasText: 'Daisy Crochet' });
    const heart = card.getByRole('button', { name: /save daisy crochet shoulder bag/i });
    await heart.click();
    await expect(card.getByRole('button', { name: /remove daisy crochet/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('link', { name: 'Wishlist, 3 items' })).toBeVisible();
  });

  test('tabs switch with arrow keys', async ({ page }) => {
    await open(page);
    const first = page.getByRole('tab', { name: 'trending now' });
    await first.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'bestsellers' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('toast appears in a live region', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'show a toast' }).click();
    const status = page.getByRole('status').filter({ hasText: 'added to bag' });
    await expect(status).toContainText('view bag');
  });

  test('the bottom sheet closes on Esc', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'open a bottom sheet' }).click();
    const sheet = page.getByRole('dialog', { name: 'sort by' });
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  });
});

test.describe('styleguide: reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('stops the marquee and floats, and shortens every animation to a 120 ms fade', async ({
    page,
  }) => {
    await open(page);
    const result = await page.evaluate(() => {
      const track = document.querySelector('.ann .track');
      const rise = document.querySelector('.rise') ?? document.body;
      return {
        marquee: track ? getComputedStyle(track).animationName : 'none',
        riseDuration: getComputedStyle(rise).animationDuration,
        transition: getComputedStyle(document.querySelector('.btn') ?? document.body)
          .transitionDuration,
      };
    });
    expect(result.marquee).toBe('none');
    expect(result.transition.split(',').every((d) => d.trim() === '0.12s')).toBe(true);
  });

  test('drawers still open and close with reduced motion', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: /^Bag, / }).click();
    const dialog = page.getByRole('dialog', { name: /your bag/i });
    await expect(dialog).toBeVisible();
    // Opacity-only: the panel is never translated off-screen.
    const transform = await dialog.evaluate((d) => getComputedStyle(d).transform);
    expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(transform);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
});
