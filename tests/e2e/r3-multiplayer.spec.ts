import { test, expect } from '@playwright/test';

test.describe('R3 client & multiplayer completion', () => {
  test('browser refresh reclaims active seat and hides private inspection on tab hide', async ({ browser }) => {
    // This test deliberately lets the real 15s initial peek deadline expire.
    test.slow();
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

      await expect(host.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
      // Inspect slot 0 -> visible, then hide tab -> private face disappears
      await host.locator('[data-testid$="-0"]').first().click();
      await expect(host.getByTestId('inspection-face')).toHaveCount(1);
      await host.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect(host.getByTestId('inspection-face')).toHaveCount(0);
      await expect(host.getByRole('button', { name: 'Peek done' })).toBeDisabled();

      // Resync can cross the peek deadline. Check connection recovery directly
      // and let the server advance without racing a disappearing button.
      await host.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect(host.getByTestId('hud')).toContainText('Connected', { timeout: 10000 });
      await expect(host.getByTestId('phase-label')).toHaveText('Phase: PLAYING', { timeout: 20000 });
      await expect(host.getByTestId('inspection-face')).toHaveCount(0);

      // Reload guest browser in the same tab -> must reclaim Bob's seat in PLAYING
      await guest.reload();
      await expect(guest.getByTestId('phase-label')).toHaveText('Phase: PLAYING', { timeout: 10000 });
      await expect(guest.getByTestId('turn-player')).toContainText('Alice');

      // Explicit Leave room forfeits 2-player match -> host sees FORFEIT results
      await guest.getByRole('button', { name: 'Leave room' }).click();
      await expect(guest.getByLabel('Nickname')).toBeVisible();
      await expect(host.getByTestId('results-outcome')).toContainText('Forfeit win');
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

  test('two consecutive matches with rematch roster change and host migration', async ({ browser }) => {
    // This budget covers three browsers and two full matches on traced Windows WebKit.
    test.setTimeout(150000);
    const ctx1 = await browser.newContext();
    const ctx2 = await browser.newContext();
    const ctx3 = await browser.newContext();
    const p1 = await ctx1.newPage();
    const p2 = await ctx2.newPage();
    const p3 = await ctx3.newPage();
    let testErr: unknown;

    try {
      await p1.goto('/');
      await p1.getByLabel('Nickname').fill('Alice');
      await p1.getByRole('button', { name: 'Create room' }).click();
      const roomCode = (await p1.getByTestId('room-code').textContent())!.trim();

      for (const [page, name] of [
        [p2, 'Bob'],
        [p3, 'Charlie'],
      ] as const) {
        await page.goto('/');
        await page.getByLabel('Nickname').fill(name);
        await page.getByLabel('Room code').fill(roomCode);
        await page.getByRole('button', { name: 'Join room' }).click();
        await expect(page.getByTestId('room-code')).toHaveText(roomCode);
      }

      await p1.getByRole('button', { name: 'Ready' }).click();
      await p2.getByRole('button', { name: 'Ready' }).click();
      await p3.getByRole('button', { name: 'Ready' }).click();
      await p1.getByRole('button', { name: 'Start match' }).click();

      await p1.getByRole('button', { name: 'Peek done' }).click();
      await p2.getByRole('button', { name: 'Peek done' }).click();
      await p3.getByRole('button', { name: 'Peek done' }).click();
      await expect(p1.getByTestId('phase-label')).toHaveText('Phase: PLAYING');

      // Match 1: Alice calls Kabbo pre-draw (ends turn immediately); Bob & Charlie complete final turns
      await p1.getByRole('button', { name: 'Call Kabbo' }).click();

      await expect(p2.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
      await p2.getByRole('button', { name: 'Draw' }).click();
      await p2.getByRole('button', { name: 'Discard drawn' }).click();

      await expect(p3.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
      await p3.getByRole('button', { name: 'Draw' }).click();
      await p3.getByRole('button', { name: 'Discard drawn' }).click();

      await expect(p1.getByTestId('results')).toBeVisible({ timeout: 8000 });
      await expect(p2.getByTestId('results')).toBeVisible({ timeout: 8000 });
      await expect(p3.getByTestId('results')).toBeVisible({ timeout: 8000 });

      // Rematch: Alice (former host) opts in then withdraws; Bob and Charlie opt in and freshly mark Ready
      await p1.getByRole('button', { name: 'Opt in to rematch' }).click();
      await p1.getByRole('button', { name: 'Withdraw rematch' }).click();

      await p2.getByRole('button', { name: 'Opt in to rematch' }).click();
      await p3.getByRole('button', { name: 'Opt in to rematch' }).click();
      // Opt-in alone must not enable Start rematch without fresh readiness
      await expect(p1.getByRole('button', { name: 'Start rematch' })).toBeDisabled();
      await expect(p2.getByRole('button', { name: 'Start rematch' })).toHaveCount(0);
      await p2.getByRole('button', { name: 'Ready' }).click();
      await p3.getByRole('button', { name: 'Ready' }).click();

      // Bob is now earliest eligible participant -> Start rematch button becomes enabled for Bob
      await expect(p2.getByRole('button', { name: 'Start rematch' })).toBeEnabled({ timeout: 5000 });
      await p2.getByRole('button', { name: 'Start rematch' }).click();

      // Alice is excluded & returned to Home; Bob and Charlie start Match 2
      await expect(p1.getByLabel('Nickname')).toBeVisible({ timeout: 5000 });
      await expect(p2.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK', { timeout: 5000 });
      await expect(p3.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK', { timeout: 5000 });

      await p2.getByRole('button', { name: 'Peek done' }).click();
      await p3.getByRole('button', { name: 'Peek done' }).click();
      await expect(p2.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
      await expect(p2.getByTestId('draw-count')).toHaveText('Deck: 44');

      // Complete Match 2 (Bob calls Kabbo pre-draw; Charlie completes final turn)
      await p2.getByRole('button', { name: 'Call Kabbo' }).click();

      await expect(p3.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
      await p3.getByRole('button', { name: 'Draw' }).click();
      await p3.getByRole('button', { name: 'Discard drawn' }).click();

      await expect(p2.getByTestId('results')).toBeVisible({ timeout: 8000 });
      await expect(p3.getByTestId('results')).toBeVisible({ timeout: 8000 });
    } catch (err) {
      testErr = err;
    } finally {
      await p1.goto('about:blank').catch(() => {});
      await p2.goto('about:blank').catch(() => {});
      await p3.goto('about:blank').catch(() => {});
      await p1.close().catch(() => {});
      await p2.close().catch(() => {});
      await p3.close().catch(() => {});
      await Promise.race([ctx1.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
      await Promise.race([ctx2.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
      await Promise.race([ctx3.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
    }
    if (testErr) throw testErr;
  });
});
