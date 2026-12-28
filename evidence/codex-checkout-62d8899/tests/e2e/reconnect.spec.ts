import { test, expect } from '@playwright/test';

test('player reloads active match in same tab and reclaims original seat via sessionStorage', async ({
  browser,
}) => {
  const hostCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();
  let testErr: unknown;

  try {
    await host.goto('/');
    await host.getByLabel('Nickname').fill('Alice');
    await host.getByRole('button', { name: 'Create room' }).click();
    const roomCode = (await host.getByTestId('room-code').textContent())!.trim();
    expect(roomCode).toMatch(/^[A-Z0-9]{6}$/);

    await guest.goto('/');
    await guest.getByLabel('Nickname').fill('Bob');
    await guest.getByLabel('Room code').fill(roomCode);
    await guest.getByRole('button', { name: 'Join room' }).click();
    await expect(guest.getByTestId('room-code')).toHaveText(roomCode);

    await host.getByRole('button', { name: 'Ready' }).click();
    await guest.getByRole('button', { name: 'Ready' }).click();
    await host.getByRole('button', { name: 'Start match' }).click();

    await host.getByRole('button', { name: 'Peek done' }).click();
    await guest.getByRole('button', { name: 'Peek done' }).click();
    await expect(guest.getByTestId('phase-label')).toHaveText('Phase: PLAYING');

    const storedBefore = await guest.evaluate((code) => {
      return sessionStorage.getItem(`kabbo:session:${code}`);
    }, roomCode);
    expect(storedBefore).not.toBeNull();
    const parsedBefore = JSON.parse(storedBefore!) as { playerId: string };

    // Reload guest page in the same tab -> must reclaim original seat in PLAYING
    await guest.reload();
    await expect(guest.getByTestId('phase-label')).toHaveText('Phase: PLAYING', { timeout: 10000 });
    await expect(guest.getByTestId('turn-player')).toContainText('Alice');

    const storedAfter = await guest.evaluate((code) => {
      return sessionStorage.getItem(`kabbo:session:${code}`);
    }, roomCode);
    expect(JSON.parse(storedAfter!).playerId).toBe(parsedBefore.playerId);
  } catch (err) {
    testErr = err;
  } finally {
    await host.goto('about:blank').catch(() => {});
    await guest.goto('about:blank').catch(() => {});
    await hostCtx.close().catch(() => {});
    await guestCtx.close().catch(() => {});
  }
  if (testErr) throw testErr;
});
