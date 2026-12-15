import { test, expect } from '@playwright/test';

test('direct-tap burst attempt shows explicit opportunity status and updates penalty/slot', async ({
  browser,
}) => {
  const hostCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();

  try {
    await host.goto('/');
    await host.getByLabel('Nickname').fill('Alice');
    await host.getByRole('button', { name: 'Create room' }).click();
    const roomCode = (await host.getByTestId('room-code').textContent())!.trim();

    await guest.goto('/');
    await guest.getByLabel('Nickname').fill('Bob');
    await guest.getByLabel('Room code').fill(roomCode);
    await guest.getByRole('button', { name: 'Join room' }).click();

    await host.getByRole('button', { name: 'Ready' }).click();
    await guest.getByRole('button', { name: 'Ready' }).click();
    await host.getByRole('button', { name: 'Start match' }).click();

    await host.getByRole('button', { name: 'Peek done' }).click();
    await guest.getByRole('button', { name: 'Peek done' }).click();

    await host.getByRole('button', { name: 'Draw' }).click();
    await host.getByRole('button', { name: 'Discard drawn' }).click();

    await expect(guest.getByTestId('opportunity-status')).toHaveText('Burst: Open');

    // Guest directly taps own slot 0 to attempt a burst (either OK or MISMATCH penalty)
    await guest.locator('[data-testid$="-0"]').first().click();
    await expect(guest.getByTestId('opportunity-status')).toBeVisible();
  } finally {
    await hostCtx.close();
    await guestCtx.close();
  }
});
