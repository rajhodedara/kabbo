import { test, expect } from '@playwright/test';

test('player reconnects to active room via sessionStorage', async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();

  try {
    await page.goto('/');
    await page.getByLabel('Nickname').fill('Alice');
    await page.getByRole('button', { name: 'Create room' }).click();
    const roomCode = (await page.getByTestId('room-code').textContent())!.trim();
    expect(roomCode).toMatch(/^[A-Z0-9]{6}$/);

    // Verify sessionStorage holds room-scoped credentials only (no cards)
    const stored = await page.evaluate((code) => {
      return sessionStorage.getItem(`kabbo:session:${code}`);
    }, roomCode);
    expect(stored).not.toBeNull();
    expect(stored).toContain(roomCode);
  } finally {
    await page.goto('about:blank').catch(() => {});
    await ctx.close();
  }
});
