import { expect, test } from '@playwright/test';

test('room entry and bot controls stay aligned as values change', async ({ page }) => {
  await page.goto('/');
  const nickname = page.getByLabel('Nickname');
  const code = page.getByLabel('Room code');
  const bots = page.getByLabel('Bot opponents');
  await nickname.fill('Sage');
  await page.evaluate(() => document.fonts.ready);
  const sizes = [[320, 568], [390, 844], [568, 320], [844, 390], [768, 1024], [1280, 800]] as const;
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await code.clear();
    const bounds = await code.boundingBox();
    await code.fill('9');
    expect(await code.boundingBox()).toEqual(bounds);
    await code.fill('9cj-q98');
    await expect(code).toHaveValue('9CJQ98');
    expect(await code.boundingBox()).toEqual(bounds);
    await expect(bots).toHaveCSS('appearance', 'none');
    const clipped = await page.locator('.launch-bar button, .launch-bar input').evaluateAll(controls =>
      controls.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.outerHTML));
    expect(clipped, String(width)).toEqual([]);
  }

  await code.clear();
  await page.getByRole('button', { name: 'Create room' }).click();
  const invite = page.getByTestId('room-code');
  await expect(invite).toBeVisible();
  await expect(bots).toHaveCSS('appearance', 'none');
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await bots.selectOption('0');
    const bounds = await invite.boundingBox();
    await bots.selectOption('5');
    expect(await invite.boundingBox()).toEqual(bounds);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
