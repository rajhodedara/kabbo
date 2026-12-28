# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: layout.spec.ts >> Kabbo M1 circular table layout >> 2-6 seats render without center-pile overlap at mobile-390x844
- Location: tests\e2e\layout.spec.ts:64:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByTestId('game-table')
Expected: visible
Error: Target crashed 

Call log:
  - Expect "toBeVisible" getByTestId('game-table') with timeout 5000ms
  - waiting for getByTestId('game-table')
  - Target crashed

```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | 
  3   | const VIEWPORTS = [
  4   |   { name: 'mobile-320x568', width: 320, height: 568 },
  5   |   { name: 'mobile-375x667', width: 375, height: 667 },
  6   |   { name: 'mobile-390x844', width: 390, height: 844 },
  7   |   { name: 'landscape-568x320', width: 568, height: 320 },
  8   |   { name: 'landscape-667x375', width: 667, height: 375 },
  9   |   { name: 'landscape-844x390', width: 844, height: 390 },
  10  |   { name: 'desktop-1280x800', width: 1280, height: 800 },
  11  | ] as const;
  12  | 
  13  | test.describe('Kabbo M1 circular table layout', () => {
  14  |   test('base slot coordinates remain identical after remove-slot, forfeit, and append-penalty', async ({
  15  |     page,
  16  |   }) => {
  17  |     await page.setViewportSize({ width: 390, height: 844 });
  18  |     await page.goto('/?fixture=1');
  19  | 
  20  |     const slot = page.getByTestId('p4-3');
  21  |     const before = await slot.boundingBox();
  22  |     expect(before).not.toBeNull();
  23  | 
  24  |     await page.getByRole('button', { name: 'Remove slot 1' }).click();
  25  |     expect(await slot.boundingBox()).toEqual(before);
  26  | 
  27  |     await page.getByRole('button', { name: 'Forfeit seat' }).click();
  28  |     expect(await slot.boundingBox()).toEqual(before);
  29  | 
  30  |     await page.getByRole('button', { name: 'Append penalty' }).click();
  31  |     expect(await slot.boundingBox()).toEqual(before);
  32  | 
  33  |     await slot.tap();
  34  |     await expect(page.getByTestId('selection')).toHaveText('p4-3');
  35  |     await expect(page.getByTestId('command-count')).toHaveText('1');
  36  |   });
  37  | 
  38  |   test('scrolling penalty strip never triggers a burst and preserves sparse slot identity', async ({
  39  |     page,
  40  |   }) => {
  41  |     await page.setViewportSize({ width: 375, height: 667 });
  42  |     await page.goto('/?fixture=1');
  43  | 
  44  |     await page.getByRole('button', { name: 'Overflow' }).click();
  45  |     const strip = page.getByTestId('penalty-strip-p1');
  46  |     await expect(strip).toBeVisible();
  47  | 
  48  |     await strip.evaluate((el) => {
  49  |       el.scrollLeft = 80;
  50  |     });
  51  | 
  52  |     await expect(page.getByTestId('command-count')).toHaveText('0');
  53  |     const scrollLeft = await strip.evaluate((el) => el.scrollLeft);
  54  |     expect(scrollLeft).toBeGreaterThan(0);
  55  | 
  56  |     const sparseSlot = page.getByTestId('p1-53');
  57  |     await sparseSlot.scrollIntoViewIfNeeded();
  58  |     await sparseSlot.tap();
  59  |     await expect(page.getByTestId('selection')).toHaveText('p1-53');
  60  |     await expect(page.getByTestId('command-count')).toHaveText('1');
  61  |   });
  62  | 
  63  |   for (const vp of VIEWPORTS) {
  64  |     test(`2-6 seats render without center-pile overlap at ${vp.name}`, async ({ page }) => {
  65  |       await page.setViewportSize({ width: vp.width, height: vp.height });
  66  |       await page.goto('/?fixture=1');
  67  | 
  68  |       for (const count of [2, 3, 4, 5, 6]) {
  69  |         await page.getByLabel('Seat count').selectOption(String(count));
  70  |         const table = page.getByTestId('game-table');
> 71  |         await expect(table).toBeVisible();
      |                             ^ Error: expect(locator).toBeVisible() failed
  72  | 
  73  |         const tableBox = await table.boundingBox();
  74  |         expect(tableBox).not.toBeNull();
  75  | 
  76  |         const seatBoxes = await page.locator('[data-testid^="seat-"]').evaluateAll((els) =>
  77  |           els.map((el) => {
  78  |             const r = el.getBoundingClientRect();
  79  |             return {
  80  |               id: el.getAttribute('data-testid'),
  81  |               left: r.left,
  82  |               top: r.top,
  83  |               right: r.right,
  84  |               bottom: r.bottom,
  85  |             };
  86  |           }),
  87  |         );
  88  |         for (const sb of seatBoxes) {
  89  |           expect(sb.left, `${sb.id} left`).toBeGreaterThanOrEqual(tableBox!.x - 1);
  90  |           expect(sb.top, `${sb.id} top`).toBeGreaterThanOrEqual(tableBox!.y - 1);
  91  |           expect(sb.right, `${sb.id} right`).toBeLessThanOrEqual(
  92  |             tableBox!.x + tableBox!.width + 1,
  93  |           );
  94  |           expect(sb.bottom, `${sb.id} bottom`).toBeLessThanOrEqual(
  95  |             tableBox!.y + tableBox!.height + 1,
  96  |           );
  97  |         }
  98  | 
  99  |         const slotResults = await page.locator('.kabbo-slot--base').evaluateAll((els) =>
  100 |           els.map((el) => {
  101 |             const r = el.getBoundingClientRect();
  102 |             const cx = r.left + r.width / 2;
  103 |             const cy = r.top + r.height / 2;
  104 |             const hit = document.elementFromPoint(cx, cy);
  105 |             return {
  106 |               id: el.getAttribute('data-testid'),
  107 |               width: r.width,
  108 |               height: r.height,
  109 |               hitMatches: hit === el || el.contains(hit),
  110 |             };
  111 |           }),
  112 |         );
  113 |         expect(slotResults.length).toBe(count * 4);
  114 |         for (const b of slotResults) {
  115 |           expect(b.width).toBeGreaterThanOrEqual(28);
  116 |           expect(b.height).toBeGreaterThanOrEqual(28);
  117 |           expect(b.hitMatches, `hit test failed for ${b.id}`).toBe(true);
  118 |         }
  119 |       }
  120 |     });
  121 |   }
  122 | 
  123 |   test('capture M1 screenshots (portrait, landscape, overflow, desktop)', async ({
  124 |     page,
  125 |     browserName,
  126 |   }) => {
  127 |     await page.setViewportSize({ width: 390, height: 844 });
  128 |     await page.goto('/?fixture=1');
  129 |     await page.screenshot({ path: `docs/m1/${browserName}-portrait-390x844.png` });
  130 | 
  131 |     await page.getByRole('button', { name: 'Overflow' }).click();
  132 |     await page.getByRole('button', { name: 'Long names' }).click();
  133 |     await page.screenshot({ path: `docs/m1/${browserName}-overflow-390x844.png` });
  134 | 
  135 |     await page.setViewportSize({ width: 844, height: 390 });
  136 |     await page.screenshot({ path: `docs/m1/${browserName}-landscape-844x390.png` });
  137 | 
  138 |     await page.setViewportSize({ width: 1280, height: 800 });
  139 |     await page.screenshot({ path: `docs/m1/${browserName}-desktop-1280x800.png` });
  140 |   });
  141 | });
  142 | 
```