// Dev-only geometry audit for the fixture table. Requires Vite + test server running.
// Usage: node scripts/ui-measure.mjs
import { chromium } from '@playwright/test';

const BASE = process.env.KABBO_BASE_URL ?? 'http://127.0.0.1:5173';
const VIEWPORTS = [
  { name: '320x568', width: 320, height: 568 },
  { name: '390x844', width: 390, height: 844 },
  { name: '568x320', width: 568, height: 320 },
  { name: '667x375', width: 667, height: 375 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1440x900', width: 1440, height: 900 },
];

const intersects = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
const fmt = (r) => `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${BASE}/?fixture=1`);
let problems = 0;
for (const vp of VIEWPORTS) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  for (const count of [2, 3, 4, 5, 6]) {
    await page.getByLabel('Seat count').selectOption(String(count));
    await page.waitForTimeout(80);
    const data = await page.evaluate(() => {
      const rect = (el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      };
      const table = document.querySelector('[data-testid="game-table"]');
      const seats = [...document.querySelectorAll('.kabbo-seat')].map((el) => ({
        id: el.getAttribute('data-testid'),
        rect: rect(el),
      }));
      const center = document.querySelector('.table-center');
      const piles = document.querySelector('.kabbo-center-piles');
      const msg = document.querySelector('.table-message');
      const slot = document.querySelector('.kabbo-slot--base');
      return {
        table: rect(table),
        seats,
        center: center ? rect(center) : null,
        piles: piles ? rect(piles) : null,
        msg: msg ? rect(msg) : null,
        slot: slot ? rect(slot) : null,
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
      };
    });
    const issues = [];
    if (data.overflowX) issues.push('page horizontal overflow');
    for (const s of data.seats) {
      if (s.rect.left < data.table.left - 1 || s.rect.right > data.table.right + 1 || s.rect.top < data.table.top - 1 || s.rect.bottom > data.table.bottom + 1) {
        issues.push(`${s.id} outside table (${fmt(s.rect)})`);
      }
    }
    for (let i = 0; i < data.seats.length; i += 1) {
      for (let j = i + 1; j < data.seats.length; j += 1) {
        if (intersects(data.seats[i].rect, data.seats[j].rect)) issues.push(`seat overlap ${data.seats[i].id}/${data.seats[j].id}`);
      }
      for (const key of ['piles', 'msg']) {
        if (data[key] && intersects(data.seats[i].rect, data[key])) issues.push(`seat ${data.seats[i].id} overlaps ${key}`);
      }
    }
    if (data.center && data.msg && data.piles) {
      if (intersects(data.msg, data.piles)) issues.push('message overlaps piles');
    }
    const slot = data.slot;
    console.log(`${vp.name} n=${count}: slot ${slot.width.toFixed(0)}x${slot.height.toFixed(0)} ${issues.length ? 'ISSUES: ' + issues.join('; ') : 'ok'}`);
    problems += issues.length;
  }
}
await browser.close();
console.log(problems === 0 ? 'GEOMETRY OK' : `${problems} geometry issue(s)`);
