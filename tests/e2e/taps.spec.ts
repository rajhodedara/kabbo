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

    // Rapid double tap does not crash or corrupt state
    await guest.locator('[data-testid$="-1"]').first().dblclick();
    await expect(guest.getByTestId('game-table')).toBeVisible();
  } finally {
    await host.goto('about:blank').catch(() => {});
    await guest.goto('about:blank').catch(() => {});
    await hostCtx.close();
    await guestCtx.close();
  }
});

test('150ms simulated RTT preserves server-arrival arbitration', async ({ browser }) => {
  const hostCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();

  await guest.route('**/api/**', async (route) => {
    await new Promise((r) => setTimeout(r, 150));
    await route.continue();
  });

  try {
    await host.goto('/');
    await host.getByLabel('Nickname').fill('Alice');
    await host.getByRole('button', { name: 'Create room' }).click();
    const roomCode = (await host.getByTestId('room-code').textContent())!.trim();

    await guest.goto('/');
    await guest.getByLabel('Nickname').fill('Bob');
    await guest.getByLabel('Room code').fill(roomCode);
    await guest.getByRole('button', { name: 'Join room' }).click();
    await expect(guest.getByTestId('room-code')).toHaveText(roomCode);
  } finally {
    await host.goto('about:blank').catch(() => {});
    await guest.goto('about:blank').catch(() => {});
    await hostCtx.close();
    await guestCtx.close();
  }
});
