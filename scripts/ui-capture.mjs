// Dev-only UI capture harness. Requires the local Vite app and test server to be running.
// Usage: node scripts/ui-capture.mjs [outDir]
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.KABBO_BASE_URL ?? 'http://127.0.0.1:5173';
const outDir = process.argv[2] ?? 'evidence/ui-refinement/captures';
await mkdir(outDir, { recursive: true });

const shot = async (page, name) => {
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  console.log(`captured ${name}`);
};

const browser = await chromium.launch();

async function newPlayer(name, viewport) {
  const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 900 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`);
  await page.getByLabel('Nickname').fill(name);
  return { ctx, page, name };
}

async function joinRoom(player, roomCode) {
  await player.page.getByLabel('Room code').fill(roomCode);
  await player.page.getByRole('button', { name: 'Join room' }).click();
  await player.page.getByTestId('room-code').waitFor();
}

try {
  const host = await newPlayer('Ava', { width: 1280, height: 800 });
  await host.page.getByRole('button', { name: 'Create room' }).click();
  const roomCode = (await host.page.getByTestId('room-code').textContent()).trim();
  const seats = [host];
  for (const name of ['Bo', 'Cleo', 'Dev', 'Eli', 'Fay']) {
    const p = await newPlayer(name, { width: 1280, height: 800 });
    await joinRoom(p, roomCode);
    seats.push(p);
  }
  await shot(host.page, 'lobby-6p-1280x800');

  for (const p of seats) {
    await p.page.getByRole('button', { name: 'Ready' }).click();
  }
  await host.page.getByRole('button', { name: 'Start match' }).click();
  await host.page.getByTestId('phase-label').waitFor();
  await host.page.waitForTimeout(250);
  await shot(host.page, 'peek-6p-1280x800');
  await host.page.locator('.kabbo-seat--local .kabbo-slot--base').first().click();
  await host.page.waitForTimeout(120);
  await shot(host.page, 'peek-revealed-6p-1280x800');

  await host.page.setViewportSize({ width: 390, height: 844 });
  await host.page.waitForTimeout(160);
  await shot(host.page, 'peek-6p-390x844');
  await host.page.locator('.kabbo-seat--local .kabbo-slot--base').nth(1).click();
  await host.page.waitForTimeout(120);
  await shot(host.page, 'peek-revealed-6p-390x844');
  await host.page.setViewportSize({ width: 320, height: 568 });
  await host.page.waitForTimeout(200);
  await shot(host.page, 'peek-6p-320x568');
  await host.page.setViewportSize({ width: 667, height: 375 });
  await host.page.waitForTimeout(200);
  await shot(host.page, 'peek-6p-667x375');
  await host.page.setViewportSize({ width: 1280, height: 800 });

  for (const p of seats) {
    const btn = p.page.getByRole('button', { name: 'Peek done' });
    await btn.click({ timeout: 4000 }).catch(() => {});
  }
  await host.page.getByTestId('phase-label').filter({ hasText: 'PLAYING' }).waitFor({ timeout: 10000 }).catch(() => {});
  await host.page.waitForTimeout(350);
  await shot(host.page, 'play-6p-1280x800');

  await host.page.setViewportSize({ width: 390, height: 844 });
  await host.page.waitForTimeout(200);
  await shot(host.page, 'play-6p-390x844');
  await host.page.setViewportSize({ width: 667, height: 375 });
  await host.page.waitForTimeout(200);
  await shot(host.page, 'play-6p-667x375');
  await host.page.setViewportSize({ width: 320, height: 568 });
  await host.page.waitForTimeout(200);
  await shot(host.page, 'play-6p-320x568');
  await host.page.setViewportSize({ width: 1280, height: 800 });

  const actorFor = async () => {
    const text = (await host.page.getByTestId('turn-player').textContent()) ?? '';
    const name = text.replace('Turn: ', '').trim();
    return seats.find((p) => p.name === name) ?? host;
  };

  // Turn 1 + burst snapshot.
  let actor = await actorFor();
  await actor.page.getByRole('button', { name: 'Draw' }).click({ timeout: 6000 });
  await actor.page.waitForTimeout(250);
  await shot(actor.page, 'drawn-6p-1280x800');
  await actor.page.setViewportSize({ width: 390, height: 844 });
  await actor.page.waitForTimeout(200);
  await shot(actor.page, 'drawn-6p-390x844');
  await actor.page.setViewportSize({ width: 320, height: 568 });
  await actor.page.waitForTimeout(200);
  await shot(actor.page, 'drawn-6p-320x568');
  await actor.page.setViewportSize({ width: 667, height: 375 });
  await actor.page.waitForTimeout(200);
  await shot(actor.page, 'drawn-6p-667x375');
  await actor.page.setViewportSize({ width: 1280, height: 800 });
  await actor.page.waitForTimeout(150);
  await actor.page.getByRole('button', { name: 'Discard drawn' }).click();
  await host.page.waitForTimeout(160);
  await shot(host.page, 'burst-6p-1280x800');
  await host.page.waitForTimeout(3200);
  const endTurn = actor.page.getByRole('button', { name: 'End turn' });
  if (await endTurn.count()) await endTurn.click().catch(() => {});

  // Second turn to capture another player's hand in the burst window.
  actor = await actorFor();
  await actor.page.getByRole('button', { name: 'Draw' }).click({ timeout: 6000 });
  await actor.page.getByRole('button', { name: 'Discard drawn' }).click();
  await host.page.waitForTimeout(160);
  await shot(host.page, 'burst-6p-turn2-1280x800');
  await host.page.waitForTimeout(3200);

  // Call Kabbo on the current actor and drive all final turns.
  actor = await actorFor();
  const callBtn = actor.page.getByRole('button', { name: 'Call Kabbo' });
  if (await callBtn.count()) {
    await callBtn.click().catch(() => {});
  }
  await host.page.waitForTimeout(500);
  await shot(host.page, 'final-round-6p-1280x800');

  for (let i = 0; i < 14; i += 1) {
    if (await host.page.getByTestId('results').count()) break;
    const active = await actorFor();
    const label = await active.page.getByTestId('phase-label').textContent().catch(() => '');
    if (label?.includes('ENDED')) break;
    const draw = active.page.getByRole('button', { name: 'Draw' });
    const enabled = await draw.isEnabled().catch(() => false);
    if (enabled) {
      await draw.click().catch(() => {});
      await active.page.getByRole('button', { name: 'Discard drawn' }).click({ timeout: 3000 }).catch(() => {});
      await active.page.waitForTimeout(3200);
      const end = active.page.getByRole('button', { name: 'End turn' });
      if (await end.count()) await end.click().catch(() => {});
    }
    await host.page.waitForTimeout(700);
  }
  await host.page.getByTestId('results').waitFor({ timeout: 12000 }).catch(() => {});
  await host.page.waitForTimeout(600);
  await shot(host.page, 'results-6p-1280x800');
  await host.page.setViewportSize({ width: 390, height: 844 });
  await host.page.waitForTimeout(200);
  await shot(host.page, 'results-6p-390x844');
  await host.page.setViewportSize({ width: 768, height: 1024 });
  await host.page.waitForTimeout(200);
  await shot(host.page, 'results-6p-768x1024');

  for (const p of seats) {
    await p.ctx.close().catch(() => {});
  }
} finally {
  await browser.close();
}
