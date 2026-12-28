// Dev-only fixture screenshots across viewports. Requires Vite running.
// Usage: node scripts/ui-fixture-shots.mjs [outDir]
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.KABBO_BASE_URL ?? 'http://127.0.0.1:5173';
const outDir = process.argv[2] ?? 'evidence/ui-refinement/fixture';
await mkdir(outDir, { recursive: true });
const VIEWPORTS = [
  { name: '320x568', width: 320, height: 568 },
  { name: '390x844', width: 390, height: 844 },
  { name: '568x320', width: 568, height: 320 },
  { name: '667x375', width: 667, height: 375 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1440x900', width: 1440, height: 900 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${BASE}/?fixture=1`);
for (const vp of VIEWPORTS) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  for (const count of [2, 6]) {
    await page.getByLabel('Seat count').selectOption(String(count));
    await page.waitForTimeout(80);
    const file = path.join(outDir, `fixture-${count}p-${vp.name}.png`);
    await page.screenshot({ path: file });
    console.log(`captured ${file}`);
  }
}
await browser.close();
