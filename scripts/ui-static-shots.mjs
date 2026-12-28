// Dev-only capture of static screens (home, modal, lobby 2p/6p) across viewports.
// Requires Vite + API running. Usage: node scripts/ui-static-shots.mjs [outDir]
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.KABBO_BASE_URL ?? 'http://127.0.0.1:5173';
const outDir = process.argv[2] ?? 'evidence/ui-refinement/static';
await mkdir(outDir, { recursive: true });

const VIEWPORTS = [
  { name: '320x568', width: 320, height: 568 },
  { name: '390x844', width: 390, height: 844 },
  { name: '667x375', width: 667, height: 375 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1440x900', width: 1440, height: 900 },
];

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();

  // Home + modal
  await page.goto(`${BASE}/`);
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(outDir, `home-${vp.name}.png`) });
    console.log(`captured home-${vp.name}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(outDir, 'modal-390x844.png') });
  console.log('captured modal-390x844');
  await page.keyboard.press('Escape');

  // Lobby 2p & 6p
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByLabel('Nickname').fill('Ava');
  await page.getByRole('button', { name: 'Create room' }).click();
  const code = (await page.getByTestId('room-code').textContent()).trim();
  const players = [page];
  for (const name of ['Bo', 'Cleo', 'Dev', 'Eli', 'Fay']) {
    const pctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await pctx.newPage();
    await p.goto(`${BASE}/`);
    await p.getByLabel('Nickname').fill(name);
    await p.getByLabel('Room code').fill(code);
    await p.getByRole('button', { name: 'Join room' }).click();
    await p.getByTestId('room-code').waitFor();
    players.push(p);
    if (players.length === 2) {
      // 2p lobby shots
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(120);
        await page.screenshot({ path: path.join(outDir, `lobby-2p-${vp.name}.png`) });
      }
      console.log('captured lobby-2p');
    }
  }
  const host = players[0];
  await host.setViewportSize({ width: 390, height: 844 });
  await host.getByRole('button', { name: 'Ready' }).click();
  await host.waitForTimeout(150);
  await host.screenshot({ path: path.join(outDir, 'lobby-6p-ready-390x844.png') });
  for (const vp of VIEWPORTS) {
    await host.setViewportSize({ width: vp.width, height: vp.height });
    await host.waitForTimeout(120);
    await host.screenshot({ path: path.join(outDir, `lobby-6p-${vp.name}.png`) });
  }
  console.log('captured lobby-6p');
  await ctx.close();
  for (const p of players.slice(1)) await p.context().close();
} finally {
  await browser.close();
}
