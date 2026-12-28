import { expect, test } from '@playwright/test';

test('room invite pre-fills the code and private peek progress survives refresh', async ({ page, browser }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => { document.body.dataset.copied = text; } },
    });
  });
  await page.goto('/');
  await page.getByLabel('Nickname').fill('Alice');
  await page.getByRole('button', { name: 'Create room' }).click();
  const code = await page.getByTestId('room-code').innerText();
  await page.getByRole('button', { name: 'Copy link' }).click();
  const link = new URL('/#room=' + code, page.url()).href;
  await expect(page.locator('body')).toHaveAttribute('data-copied', link);
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    await guest.goto(link);
    await expect(guest.getByLabel('Room code')).toHaveValue(code);
    await guest.getByLabel('Nickname').fill('Bob');
    await guest.getByLabel('Nickname').press('Enter');
    await expect(guest.getByTestId('room-code')).toHaveText(code);
    await expect(guest).toHaveURL(new URL('/', link).href);
    await guest.getByRole('button', { name: 'Ready', exact: true }).click();
    await page.getByRole('button', { name: 'Ready', exact: true }).click();
    await page.getByRole('button', { name: 'Start match' }).click();
    await expect(page.getByTestId('hud')).toContainText('Connected');
    await page.getByRole('button', { name: 'Alice, card 1, face down' }).click();
    await expect(page.getByText('One peek left.')).toBeVisible();
    await expect(guest.getByText('Peek at two of your cards.')).toBeVisible();
    await page.reload();
    await expect(page.getByText('One peek left.')).toBeVisible();
    await page.getByRole('button', { name: 'Alice, card 2, face down' }).click();
    await expect(page.getByText('Both peeks used.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Peek done' })).toBeEnabled();
  } finally {
    await guest.close();
  }
});
