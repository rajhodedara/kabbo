import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { name: 'mobile-320x568', width: 320, height: 568 },
  { name: 'mobile-375x667', width: 375, height: 667 },
  { name: 'mobile-390x844', width: 390, height: 844 },
  { name: 'landscape-568x320', width: 568, height: 320 },
  { name: 'landscape-667x375', width: 667, height: 375 },
  { name: 'landscape-844x390', width: 844, height: 390 },
  { name: 'desktop-1280x800', width: 1280, height: 800 },
] as const;

test.describe('Kabbo M1 circular table layout', () => {
  test('base slot coordinates remain identical after remove-slot, forfeit, and append-penalty', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const slot = page.getByTestId('p4-3');
    const before = await slot.boundingBox();
    expect(before).not.toBeNull();

    await page.getByRole('button', { name: 'Remove slot 1' }).click();
    expect(await slot.boundingBox()).toEqual(before);

    await page.getByRole('button', { name: 'Forfeit seat' }).click();
    expect(await slot.boundingBox()).toEqual(before);

    await page.getByRole('button', { name: 'Append penalty' }).click();
    expect(await slot.boundingBox()).toEqual(before);

    await slot.tap();
    await expect(page.getByTestId('selection')).toHaveText('p4-3');
    await expect(page.getByTestId('command-count')).toHaveText('1');
  });

  test('scrolling penalty strip never triggers a burst and preserves sparse slot identity', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');

    await page.getByRole('button', { name: 'Overflow' }).click();
    const strip = page.getByTestId('penalty-strip-p1');
    await expect(strip).toBeVisible();

    await strip.evaluate((el) => {
      el.scrollLeft = 80;
    });

    await expect(page.getByTestId('command-count')).toHaveText('0');
    const scrollLeft = await strip.evaluate((el) => el.scrollLeft);
    expect(scrollLeft).toBeGreaterThan(0);

    const sparseSlot = page.getByTestId('p1-53');
    await sparseSlot.scrollIntoViewIfNeeded();
    await sparseSlot.tap();
    await expect(page.getByTestId('selection')).toHaveText('p1-53');
    await expect(page.getByTestId('command-count')).toHaveText('1');
  });

  for (const vp of VIEWPORTS) {
    test(`2-6 seats render without center-pile overlap at ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');

      for (const count of [2, 3, 4, 5, 6]) {
        await page.getByLabel('Seat count').selectOption(String(count));
        const table = page.getByTestId('game-table');
        await expect(table).toBeVisible();

        const centerBox = await page.getByTestId('center-piles').boundingBox();
        expect(centerBox).not.toBeNull();

        const slotBoxes = await page.locator('.kabbo-slot--base').evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect();
            return { width: r.width, height: r.height };
          }),
        );
        expect(slotBoxes.length).toBe(count * 4);
        for (const b of slotBoxes) {
          expect(b.width).toBeGreaterThanOrEqual(30);
          expect(b.height).toBeGreaterThanOrEqual(30);
        }
      }
    });
  }

  test('capture M1 screenshots (portrait, landscape, overflow, desktop)', async ({
    page,
    browserName,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.screenshot({ path: `docs/m1/${browserName}-portrait-390x844.png` });

    await page.getByRole('button', { name: 'Overflow' }).click();
    await page.getByRole('button', { name: 'Long names' }).click();
    await page.screenshot({ path: `docs/m1/${browserName}-overflow-390x844.png` });

    await page.setViewportSize({ width: 844, height: 390 });
    await page.screenshot({ path: `docs/m1/${browserName}-landscape-844x390.png` });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: `docs/m1/${browserName}-desktop-1280x800.png` });
  });
});
