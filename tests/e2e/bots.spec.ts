import { expect, test } from '@playwright/test';

test('one human can deal, play a full turn, finish against bots and rematch', async ({ page }, info) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('Nickname').fill('Sage');
  await expect(page.getByLabel('Bot opponents')).toHaveValue('3');
  await page.getByRole('button', { name: 'Play vs bots' }).click();
  await expect(page.locator('.bot-seat')).toHaveCount(3);
  await expect(page.getByTestId('draw-count')).toHaveText('Deck: 36');
  await page.getByRole('button', { name: 'Peek done' }).click();
  await expect(page.getByTestId('turn-player')).toHaveText('Turn: Sage', { timeout: 8000 });
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await page.getByRole('button', { name: 'Discard drawn' }).click();
  await page.getByRole('button', { name: 'End turn' }).click();
  await expect(page.getByTestId('turn-player')).not.toHaveText('Turn: Sage');
  await page.screenshot({ path: info.outputPath('solo-turn.png') });
  await expect(page.getByTestId('turn-player')).toHaveText('Turn: Sage', { timeout: 30000 });
  await page.getByRole('button', { name: 'Call Kabbo' }).click();
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.results-row')).toHaveCount(4);
  await page.getByRole('button', { name: 'Opt in to rematch' }).click();
  await page.getByRole('button', { name: 'Ready', exact: true }).click();
  await page.getByRole('button', { name: 'Start rematch' }).click();
  await expect(page.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
  await expect(page.locator('.bot-seat')).toHaveCount(3);
});
