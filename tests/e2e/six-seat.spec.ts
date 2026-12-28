import { expect, test } from '@playwright/test';

test('six seats keep their cards on the felt and the local hand anchored through a draw', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('Nickname').fill('Sage');
  await page.getByLabel('Bot opponents').selectOption('5');
  await page.getByRole('button', { name: 'Play vs bots' }).click();
  await expect(page.locator('.bot-seat')).toHaveCount(5);
  await page.getByRole('button', { name: 'Peek done' }).click();
  const draw = page.getByRole('button', { name: 'Draw', exact: true });
  await expect(draw).toBeEnabled({ timeout: 8000 });
  await page.evaluate(() => document.fonts.ready);
  const hand = page.locator('.kabbo-seat--local .kabbo-hand__base-grid');
  const before = await hand.boundingBox();
  await draw.click();
  await expect(page.getByTestId('pending-draw')).toBeVisible();
  await expect(page.locator('.kabbo-flight-card')).toHaveCount(0);
  expect(await hand.boundingBox()).toEqual(before);

  for (const [width, height] of [[390, 844], [320, 568], [375, 667], [844, 390], [568, 320], [1024, 730], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    const problems = await page.locator('.kabbo-tray').evaluate(tray => {
      const bounds = tray.getBoundingClientRect();
      const errors: string[] = [];
      for (const el of tray.querySelectorAll('.kabbo-slot--base, .kabbo-pile, .table-message')) {
        const r = el.getBoundingClientRect();
        if (r.left < bounds.left || r.top < bounds.top || r.right > bounds.right || r.bottom > bounds.bottom) {
          errors.push(el.className + ' crosses the rail');
        }
        if (el.matches('button')) {
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (!el.contains(hit)) errors.push(el.className + ' covered');
        }
      }
      return errors;
    });
    expect(problems, width + 'x' + height).toEqual([]);
    if (width === 390 || width === 1280) {
      await page.screenshot({ path: info.outputPath('draw-' + width + '.png') });
    }
  }
  await page.getByRole('button', { name: 'Discard drawn' }).click();
  await expect(page.locator('.kabbo-pile--discard .kabbo-card--face')).toHaveCSS('opacity', '1');
  await expect(page.getByTestId('pending-draw')).toHaveCount(0);
});
