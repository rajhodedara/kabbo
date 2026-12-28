// Dev-only 2-player capture: peek reveal, power draw/target, inspection, penalty, results/rematch.
// Requires Vite + API running. Usage: node scripts/ui-power-capture.mjs [outDir]
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.KABBO_BASE_URL ?? 'http://127.0.0.1:5173';
const outDir = process.argv[2] ?? 'evidence/ui-refinement/power';
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();
const shot = async (page, name) => {
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  console.log(`captured ${name}`);
};
const sizes = async (page, prefix, page2) => {
  await shot(page, `${prefix}-1280x800`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(180);
  await shot(page, `${prefix}-390x844`);
  await page.setViewportSize({ width: 667, height: 375 });
  await page.waitForTimeout(180);
  await shot(page, `${prefix}-667x375`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(120);
};

try {
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const host = await ctxA.newPage();
  const guest = await ctxB.newPage();
  const players = [
    { name: 'Ava', page: host },
    { name: 'Bo', page: guest },
  ];
  const actorFor = async () => {
    const text = (await host.getByTestId('turn-player').textContent()) ?? '';
    const name = text.replace('Turn: ', '').trim();
    return players.find((p) => p.name === name) ?? players[0];
  };

  await host.goto(`${BASE}/`);
  await host.getByLabel('Nickname').fill('Ava');
  await host.getByRole('button', { name: 'Create room' }).click();
  const code = (await host.getByTestId('room-code').textContent()).trim();
  await guest.goto(`${BASE}/`);
  await guest.getByLabel('Nickname').fill('Bo');
  await guest.getByLabel('Room code').fill(code);
  await guest.getByRole('button', { name: 'Join room' }).click();
  await guest.getByTestId('room-code').waitFor();

  await host.getByRole('button', { name: 'Ready' }).click();
  await guest.getByRole('button', { name: 'Ready' }).click();
  await host.getByRole('button', { name: 'Start match' }).click();
  await host.getByTestId('phase-label').waitFor();
  await host.waitForTimeout(250);

  await host.locator('.kabbo-seat--local .kabbo-slot--base').first().click();
  await host.waitForTimeout(140);
  await shot(host, 'peek-revealed-2p-1280x800');
  await host.setViewportSize({ width: 390, height: 844 });
  await host.waitForTimeout(140);
  await shot(host, 'peek-revealed-2p-390x844');
  await host.setViewportSize({ width: 1280, height: 800 });
  await host.waitForTimeout(200);

  await host.getByRole('button', { name: 'Peek done' }).click({ timeout: 4000 }).catch(() => {});
  await guest.getByRole('button', { name: 'Peek done' }).click({ timeout: 4000 }).catch(() => {});
  await host.getByTestId('phase-label').filter({ hasText: 'PLAYING' }).waitFor({ timeout: 10000 });
  await host.waitForTimeout(300);
  await sizes(host, 'play-2p');
  await shot(guest, 'play-2p-guest-1280x800');

  let sawPower = false;
  let sawPenalty = false;
  let sawDrawn = false;

  for (let step = 0; step < 40 && !(sawPower && sawPenalty); step += 1) {
    if (await host.getByTestId('results').count()) break;
    const actor = await actorFor();
    const p = actor.page;
    const draw = p.getByRole('button', { name: 'Draw' });
    const enabled = await draw.isEnabled().catch(() => false);
    if (!enabled) {
      await host.waitForTimeout(500);
      continue;
    }
    await draw.click();
    await p.getByTestId('pending-draw').waitFor({ timeout: 4000 }).catch(() => {});
    await p.waitForTimeout(150);
    if (!sawDrawn) {
      await sizes(p, 'drawn-2p');
      sawDrawn = true;
    }
    const usePower = p.getByRole('button', { name: 'Use power' });
    if ((await usePower.count()) > 0) {
      if (!sawPower) {
        await sizes(p, 'power-drawn-2p');
        await usePower.click();
        await p.waitForTimeout(250);
        const status = (await p.getByTestId('power-status').textContent()) ?? '';
        await sizes(p, 'power-target-2p');
        if (status.startsWith('JACK')) {
          await p.locator('.kabbo-seat--local .kabbo-slot--base').first().click();
        } else {
          await p.locator('.kabbo-seat--opponent .kabbo-slot--base').first().click();
        }
        await p.waitForTimeout(180);
        if (status.startsWith('KING')) {
          await p.waitForTimeout(120);
          await shot(p, 'king-decision-2p-1280x800');
          const skip = p.getByRole('button', { name: 'Skip swap' });
          if (await skip.count()) await skip.click().catch(() => {});
        }
        await shot(p, 'power-inspected-2p-1280x800');
        sawPower = true;
        // Wait for inspection to expire so no private face lingers
        await p.waitForTimeout(3400);
        const end = p.getByRole('button', { name: 'End turn' });
        if (await end.count()) await end.click().catch(() => {});
        continue;
      }
      await usePower.click().catch(() => {});
      await p.waitForTimeout(200);
      const status = (await p.getByTestId('power-status').textContent().catch(() => '')) ?? '';
      if (status.startsWith('JACK')) {
        await p.locator('.kabbo-seat--local .kabbo-slot--base').first().click().catch(() => {});
      } else {
        await p.locator('.kabbo-seat--opponent .kabbo-slot--base').first().click().catch(() => {});
      }
      await p.waitForTimeout(400);
      const skip = p.getByRole('button', { name: 'Skip swap' });
      if (await skip.count()) await skip.click().catch(() => {});
      await p.waitForTimeout(3400);
      const end = p.getByRole('button', { name: 'End turn' });
      if (await end.count()) await end.click().catch(() => {});
      continue;
    }

    await p.getByRole('button', { name: 'Discard drawn' }).click();
    if (!sawPenalty) {
      // During the open burst window, try a wrong/late tap from the other player to surface a penalty.
      const other = players.find((x) => x.name !== actor.name) ?? players[0];
      await other.page.waitForTimeout(220);
      const opp = other.page.locator('.kabbo-seat--opponent .kabbo-slot--targetable').first();
      if (await opp.count()) {
        await opp.click({ timeout: 1500 }).catch(() => {});
        await other.page.waitForTimeout(260);
        const strip = other.page.locator('[data-testid^="penalty-strip-"]');
        if ((await strip.count()) > 0) {
          await sizes(other.page, 'penalty-2p');
          sawPenalty = true;
        }
        const transfer = other.page.getByTestId('transfer-status');
        if ((await transfer.count()) > 0) {
          await sizes(other.page, 'transfer-2p');
          await other.page
            .locator('.kabbo-seat--local .kabbo-slot--targetable')
            .first()
            .click()
            .catch(() => {});
          await other.page.waitForTimeout(300);
        }
      }
    }
    await p.waitForTimeout(3200);
    const end = p.getByRole('button', { name: 'End turn' });
    if (await end.count()) await end.click().catch(() => {});
    await host.waitForTimeout(350);
  }

  console.log(`sawPower=${sawPower} sawPenalty=${sawPenalty} sawDrawn=${sawDrawn}`);
  // Guest reload reclaims seat; host sees reconnect while offline.
  await guest.reload();
  await guest.getByTestId('phase-label').waitFor({ timeout: 10000 }).catch(() => {});
  await shot(host, 'reconnected-2p-1280x800');

  await ctxA.close().catch(() => {});
  await ctxB.close().catch(() => {});
} finally {
  await browser.close();
}
