import { test, expect } from '@playwright/test';
import type { ProjectedGameState } from '@kabbo/shared';

for (const reduced of [false, true]) {
  test('swap marks exact slots and clears both backs, reduced motion ' + reduced, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    // Supply a deterministic public cue on the first draw instead of waiting for a random King.
    await page.routeWebSocket(/socket\.io/, ws => {
      const server = ws.connectToServer();
      ws.onMessage(msg => server.send(msg));
      server.onMessage(msg => {
        if (typeof msg === 'string' && msg.startsWith('42["state",')) {
          const packet = JSON.parse(msg.slice(2));
          const state: ProjectedGameState = packet[1].state;
          if (state.myPendingDraw) {
            const other = state.players.find(p => p.isBot)!.id;
            state.moveCue = { kind: 'kingSwap', actor: other, slot: 1, other: state.viewerId, otherSlot: 2 };
            ws.send('42' + JSON.stringify(packet));
            return;
          }
        }
        ws.send(msg);
      });
    });
    await page.goto('/');
    await page.getByLabel('Nickname').fill('Morgan');
    await page.getByRole('button', { name: 'Play vs bots' }).click();
    await page.getByRole('button', { name: 'Peek done' }).click();
    await page.getByRole('button', { name: 'Draw', exact: true }).click();
    const flights = page.locator('.swap-flight');
    await expect(page.locator('.changed-slot')).toHaveCount(2);
    await expect(flights).toHaveCount(reduced ? 0 : 2);
    await expect(page.getByTestId('table-activity')).toContainText('swapped card 2 with your card 3');
    await expect(flights).toHaveCount(0);
    await expect(page.locator('.changed-slot')).toHaveCount(0);
  });
}

test('a drawn replacement marks one slot for the player and the opponent', async ({ browser }) => {
  const host = await browser.newPage();
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await host.goto('/');
    await host.getByLabel('Nickname').fill('Morgan');
    await host.getByRole('button', { name: 'Create room' }).click();
    const code = (await host.getByTestId('room-code').innerText()).trim();
    await guest.goto('/');
    await guest.getByLabel('Nickname').fill('Sam');
    await guest.getByLabel('Room code').fill(code);
    await guest.getByRole('button', { name: 'Join room' }).click();
    const pages = [host, guest];
    await Promise.all(pages.map(p => p.getByRole('button', { name: 'Ready' }).click()));
    await host.getByRole('button', { name: 'Start match' }).click();
    await Promise.all(pages.map(p => p.getByRole('button', { name: 'Peek done' }).click()));
    await host.getByRole('button', { name: 'Draw', exact: true }).click();
    await expect(host.getByTestId('pending-draw')).toBeVisible();
    await expect(guest.getByTestId('pending-draw')).toHaveCount(0);
    await host.locator('.kabbo-seat--local [data-slot="2"]').click();
    await Promise.all(pages.map(async p => {
      await expect(p.locator('.exchange-flight')).toHaveCount(2);
      await expect(p.locator('.changed-slot')).toHaveCount(1);
      const seat = p === host ? '.kabbo-seat--local' : '.kabbo-seat--opponent';
      await expect(p.locator(seat + ' [data-slot="2"] .changed-slot')).toBeVisible();
      await expect(p.getByTestId('table-activity')).toContainText('Morgan replaced card 3');
      await expect(p.locator('.exchange-flight')).toHaveCount(0);
      await expect(p.locator(seat + ' [data-slot="2"] .kabbo-card--back')).toBeVisible();
      await expect(p.locator('.changed-slot')).toHaveCount(0);
    }));
  } finally {
    await Promise.all([host.close(), guest.close()]);
  }
});
