import { test, expect } from '@playwright/test';

test('two-browser first match: create, join, peek, exchange, discard, call Kabbo, and identical results', async ({
  browser,
}, testInfo) => {
  test.setTimeout(60000);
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

    await expect(host.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
    await expect(guest.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');

    // Host inspects own slot 0 and sees the face expire before finishing peek.
    await host.locator('[data-testid$="-0"]').first().click();
    await expect(host.getByTestId('inspection-face')).toHaveCount(1);
    await expect(guest.getByTestId('inspection-face')).toHaveCount(0);
    await expect(host.getByTestId('inspection-face')).toHaveCount(0, { timeout: 7000 });
    await host.getByRole('button', { name: 'Peek done' }).click();
    await guest.getByRole('button', { name: 'Peek done' }).click();

    await expect(host.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
    await expect(host.getByTestId('draw-count')).toHaveText('Deck: 44');

    // Host draws and exchanges slot 0
    await host.getByRole('button', { name: 'Draw' }).click();
    await expect(host.getByTestId('pending-draw')).toBeVisible();
    await expect(guest.getByTestId('pending-draw')).toHaveCount(0);

    await host.screenshot({ path: testInfo.outputPath('first-match-playing.png') });

    await host.locator('[data-testid$="-0"]').first().click();
    await expect(host.getByTestId('pending-draw')).toHaveCount(0);

    // Guest draws, discards, and ends turn
    await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
    await guest.getByRole('button', { name: 'Draw' }).click();
    await guest.getByRole('button', { name: 'Discard drawn' }).click();

    // Host calls Kabbo pre-draw (after 1.5s lock, ends turn immediately)
    await expect(host.getByRole('button', { name: 'Call Kabbo' })).toBeEnabled({ timeout: 5000 });
    await host.getByRole('button', { name: 'Call Kabbo' }).click();
    await expect(host.getByTestId('kabbo-badge')).toBeVisible();

    // Guest waits for 1.5s pre-draw lock, draws, discards, and ends turn
    await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
    await guest.getByRole('button', { name: 'Draw' }).click();
    await guest.getByRole('button', { name: 'Discard drawn' }).click();

    // After 3s FINAL_BURST_WAIT, both reach ENDED with identical results
    await expect(host.getByTestId('results')).toBeVisible({ timeout: 8000 });
    await expect(guest.getByTestId('results')).toBeVisible({ timeout: 8000 });

    const hostOutcome = await host.getByTestId('results-outcome').textContent();
    const guestOutcome = await guest.getByTestId('results-outcome').textContent();
    expect(hostOutcome).toEqual(guestOutcome);
    const hostScores = await host.getByTestId('results').locator('ol').textContent();
    const guestScores = await guest.getByTestId('results').locator('ol').textContent();
    expect(hostScores).toEqual(guestScores);

    await host.screenshot({ path: testInfo.outputPath('first-match-results.png') });
  } catch (err) {
    testErr = err;
  } finally {
    await host.goto('about:blank').catch(() => {});
    await guest.goto('about:blank').catch(() => {});
    await host.close().catch(() => {});
    await guest.close().catch(() => {});
    await Promise.race([hostCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
    await Promise.race([guestCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  }
  if (testErr) throw testErr;
});

test('hands-off timeout: server auto-draws and discards on turn expiry and both browsers observe next turn', async ({
  browser,
}) => {
  test.setTimeout(90000);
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

    await guest.goto('/');
    await guest.getByLabel('Nickname').fill('Bob');
    await guest.getByLabel('Room code').fill(roomCode);
    await guest.getByRole('button', { name: 'Join room' }).click();

    await host.getByRole('button', { name: 'Ready' }).click();
    await guest.getByRole('button', { name: 'Ready' }).click();
    await host.getByRole('button', { name: 'Start match' }).click();

    await host.getByRole('button', { name: 'Peek done' }).click();
    await guest.getByRole('button', { name: 'Peek done' }).click();

    await expect(host.getByTestId('turn-player')).toHaveText('Turn: Alice');
    await expect(guest.getByTestId('turn-player')).toHaveText('Turn: Alice');

    // Take no action: 30s turn timeout auto-draws, auto-discards, and advances to Bob
    await expect(host.getByTestId('turn-player')).toHaveText('Turn: Bob', { timeout: 35000 });
    await expect(guest.getByTestId('turn-player')).toHaveText('Turn: Bob', { timeout: 35000 });
    await expect(host.getByTestId('draw-count')).toHaveText('Deck: 43');
    await expect(guest.getByTestId('top-discard')).not.toHaveText('Top: None');
  } catch (err) {
    testErr = err;
  } finally {
    await host.goto('about:blank').catch(() => {});
    await guest.goto('about:blank').catch(() => {});
    await host.close().catch(() => {});
    await guest.close().catch(() => {});
    await Promise.race([hostCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
    await Promise.race([guestCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  }
  if (testErr) throw testErr;
});
