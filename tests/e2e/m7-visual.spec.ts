import { test, expect } from '@playwright/test';

const EXTRA_VIEWPORTS = [
  { name: 'tablet-768x1024', width: 768, height: 1024 },
  { name: 'desktop-1440x900', width: 1440, height: 900 },
] as const;

test.describe('M7 visual, responsive, keyboard, and motion checks', () => {
  test('each table loads its own cast and keeps every hand reachable on rotation', async ({ page }) => {
    await page.goto('/?fixture=1');
    const table = page.getByTestId('game-table');
    for (const [width, height] of [[320, 568], [568, 320]] as const) {
      await page.setViewportSize({ width, height });
      for (const seats of [2, 3, 4, 5, 6]) {
        await page.getByLabel('Seat count').selectOption(String(seats));
        await expect(table.locator('.kabbo-seat--opponent')).toHaveCount(seats - 1);
        const { image, pixels } = await table.evaluate(async el => {
          const art = new Image();
          art.src = getComputedStyle(el).backgroundImage.split('"')[1]!;
          await art.decode();
          return { image: new URL(art.src).pathname, pixels: [art.naturalWidth, art.naturalHeight] };
        });
        const wide = width > height;
        expect(pixels).toEqual(wide ? [3840, 2400] : [2160, 4320]);
        expect(image).toBe(wide && seats === 6 ? '/salon-wide.webp'
          : `/salon${wide ? '-wide' : ''}-${seats}.webp`);
        const blocked = await table.locator('.kabbo-slot--base').evaluateAll(slots =>
          slots.filter(slot => {
            const r = slot.getBoundingClientRect();
            return !slot.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          }).map(slot => slot.getAttribute('data-testid')));
        expect(blocked, `${seats} seats at ${width}×${height}`).toEqual([]);
      }
    }
  });

  for (const vp of EXTRA_VIEWPORTS) {
    test(`2-6 seats render cleanly without horizontal overflow at ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/?fixture=1');

      for (const count of [2, 3, 4, 5, 6]) {
        await page.getByLabel('Seat count').selectOption(String(count));
        const hasOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(hasOverflow, `horizontal overflow at ${vp.name} seats=${count}`).toBe(false);

        const slotResults = await page.locator('.kabbo-slot--base').evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect();
            const cx = r.left + r.width / 2;
            const cy = r.top + r.height / 2;
            const hit = document.elementFromPoint(cx, cy);
            return {
              id: el.getAttribute('data-testid'),
              width: r.width,
              height: r.height,
              hitMatches: hit === el || el.contains(hit),
            };
          }),
        );
        expect(slotResults.length).toBe(count * 4);
        for (const b of slotResults) {
          expect(b.width).toBeGreaterThanOrEqual(44);
          expect(b.height).toBeGreaterThanOrEqual(44);
          expect(b.hitMatches, `hit test failed for ${b.id}`).toBe(true);
        }
      }
    });
  }

  test('keyboard navigation and focus restoration on Home and How to Play modal', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const howToBtn = page.getByRole('button', { name: 'How to play' });
    await howToBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('how-to-play-dialog')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('how-to-play-dialog')).toHaveCount(0);
    await expect(howToBtn).toBeFocused();
  });

  test('reduced motion preference persists across reload and toggles root attribute', async ({
    page,
  }) => {
    await page.goto('/');
    const motionBtn = page.getByRole('button', { name: /Motion:/ });
    await expect(motionBtn).toHaveText('Motion: Standard');

    await motionBtn.click();
    await expect(motionBtn).toHaveText('Motion: Reduced');
    await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');

    await page.reload();
    await expect(page.getByRole('button', { name: 'Motion: Reduced' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');
  });

  test('deterministic visual snapshot: home 390x844', async ({ page, browserName }) => {
    const screenshot = {
      animations: 'disabled',
      timeout: browserName === 'webkit' ? 15000 : 5000,
    } as const;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('home-390x844.png', screenshot);
  });

  test('deterministic visual snapshot: fixture 6-seat 390x844', async ({ page, browserName }) => {
    const screenshot = {
      animations: 'disabled',
      timeout: browserName === 'webkit' ? 15000 : 5000,
    } as const;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?fixture=1');
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('fixture-6seat-390x844.png', screenshot);
  });

  test('deterministic visual snapshot: fixture 6-seat 1280x800', async ({ page, browserName }) => {
    const screenshot = {
      animations: 'disabled',
      timeout: browserName === 'webkit' ? 15000 : 5000,
    } as const;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?fixture=1');
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('fixture-6seat-1280x800.png', screenshot);
  });
});
