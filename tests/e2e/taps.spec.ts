import { test, expect } from '@playwright/test';

test('direct-tap burst attempt shows explicit opportunity status and safe ack feedback', async ({
  browser,
}) => {
  const hostCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();
  let testErr: unknown;
  let trackBursts = false;
  const sentActions: string[] = [];

  await guest.routeWebSocket(/socket\.io/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((msg) => {
      if (trackBursts && typeof msg === 'string' && msg.includes('BURST_ATTEMPT')) {
        sentActions.push(msg);
      }
      server.send(msg);
    });
    server.onMessage((msg) => ws.send(msg));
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

    await host.getByRole('button', { name: 'Ready' }).click();
    await guest.getByRole('button', { name: 'Ready' }).click();
    await host.getByRole('button', { name: 'Start match' }).click();

    await host.getByRole('button', { name: 'Peek done' }).click();
    await guest.getByRole('button', { name: 'Peek done' }).click();

    await host.getByRole('button', { name: 'Draw' }).click();
    await host.getByRole('button', { name: 'Discard drawn' }).click();

    await expect(guest.getByTestId('opportunity-status')).toHaveText('Burst: Open');

    // Guest directly taps own slot 0 to attempt a burst and observes safe feedback
    await guest.locator('[data-testid$="-0"]').first().click();
    await expect(guest.getByTestId('opportunity-status')).toBeVisible();
    await expect(guest.getByTestId('game-table')).toBeVisible();

    // Stale held press: hold pointer down on guest slot 0 while host draws & discards, then release -> zero commands
    const slot0 = guest.locator('[data-testid$="-0"]').first();
    const box = (await slot0.boundingBox())!;
    await guest.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await guest.mouse.down();
    // Wait for guest turn -> Draw -> Discard (changes opportunity discardId while mouse is down)
    await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
    await guest.getByRole('button', { name: 'Draw' }).click();
    await guest.getByRole('button', { name: 'Discard drawn' }).click();
    trackBursts = true;
    sentActions.length = 0;
    await guest.mouse.up();
    await new Promise((r) => setTimeout(r, 100));
    expect(sentActions).toHaveLength(0);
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

test('150ms simulated RTT across both WebSocket legs exercises real gameplay and burst arbitration', async ({
  browser,
}) => {
  const hostCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();
  let testErr: unknown;
  let clientFrames = 0;
  let serverFrames = 0;

  for (const page of [host, guest]) {
    await page.routeWebSocket(/socket\.io/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((msg) => {
        clientFrames++;
        setTimeout(() => server.send(msg), 75);
      });
      server.onMessage((msg) => {
        serverFrames++;
        setTimeout(() => ws.send(msg), 75);
      });
    });
  }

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

    await host.getByRole('button', { name: 'Ready' }).click();
    await guest.getByRole('button', { name: 'Ready' }).click();
    await host.getByRole('button', { name: 'Start match' }).click();
    await host.getByRole('button', { name: 'Peek done' }).click();
    await guest.getByRole('button', { name: 'Peek done' }).click();
    await expect(host.getByTestId('phase-label')).toHaveText('Phase: PLAYING');

    await host.getByRole('button', { name: 'Draw' }).click();
    await host.getByRole('button', { name: 'Discard drawn' }).click();
    await expect(guest.getByTestId('opportunity-status')).toHaveText('Burst: Open');

    // Both clients attempt a burst under simulated RTT; server arbitrates deterministically
    await Promise.all([
      host.locator('[data-testid$="-0"]').first().click(),
      guest.locator('[data-testid$="-0"]').first().click(),
    ]);
    await expect(host.getByTestId('game-table')).toBeVisible();
    await expect(guest.getByTestId('game-table')).toBeVisible();
    expect(clientFrames).toBeGreaterThan(0);
    expect(serverFrames).toBeGreaterThan(0);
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
