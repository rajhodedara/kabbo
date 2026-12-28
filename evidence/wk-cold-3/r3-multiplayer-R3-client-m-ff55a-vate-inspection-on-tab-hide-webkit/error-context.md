# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: r3-multiplayer.spec.ts >> R3 client & multiplayer completion >> browser refresh reclaims active seat and hides private inspection on tab hide
- Location: tests\e2e\r3-multiplayer.spec.ts:4:3

# Error details

```
Error: browserContext.newPage: Target page, context or browser has been closed
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | 
  3   | test.describe('R3 client & multiplayer completion', () => {
  4   |   test('browser refresh reclaims active seat and hides private inspection on tab hide', async ({ browser }) => {
  5   |     const hostCtx = await browser.newContext();
  6   |     const guestCtx = await browser.newContext();
  7   |     const host = await hostCtx.newPage();
> 8   |     const guest = await guestCtx.newPage();
      |                                  ^ Error: browserContext.newPage: Target page, context or browser has been closed
  9   |     let testErr: unknown;
  10  | 
  11  |     try {
  12  |       await host.goto('/');
  13  |       await host.getByLabel('Nickname').fill('Alice');
  14  |       await host.getByRole('button', { name: 'Create room' }).click();
  15  |       const roomCode = (await host.getByTestId('room-code').textContent())!.trim();
  16  | 
  17  |       await guest.goto('/');
  18  |       await guest.getByLabel('Nickname').fill('Bob');
  19  |       await guest.getByLabel('Room code').fill(roomCode);
  20  |       await guest.getByRole('button', { name: 'Join room' }).click();
  21  | 
  22  |       await host.getByRole('button', { name: 'Ready' }).click();
  23  |       await guest.getByRole('button', { name: 'Ready' }).click();
  24  |       await host.getByRole('button', { name: 'Start match' }).click();
  25  | 
  26  |       await expect(host.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
  27  |       // Inspect slot 0 -> visible, then hide tab -> private face disappears
  28  |       await host.locator('[data-testid$="-0"]').first().click();
  29  |       await expect(host.getByTestId('inspection-face')).toHaveCount(1);
  30  |       await host.evaluate(() => {
  31  |         Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  32  |         document.dispatchEvent(new Event('visibilitychange'));
  33  |       });
  34  |       await expect(host.getByTestId('inspection-face')).toHaveCount(0);
  35  | 
  36  |       // Finish peek and enter PLAYING
  37  |       await host.getByRole('button', { name: 'Peek done' }).click();
  38  |       await guest.getByRole('button', { name: 'Peek done' }).click();
  39  |       await expect(host.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
  40  | 
  41  |       // Reload guest browser in the same tab -> must reclaim Bob's seat in PLAYING
  42  |       await guest.reload();
  43  |       await expect(guest.getByTestId('phase-label')).toHaveText('Phase: PLAYING', { timeout: 10000 });
  44  |       await expect(guest.getByTestId('turn-player')).toContainText('Alice');
  45  | 
  46  |       // Explicit Leave room forfeits 2-player match -> host sees FORFEIT results
  47  |       await guest.getByRole('button', { name: 'Leave room' }).click();
  48  |       await expect(guest.getByLabel('Nickname')).toBeVisible();
  49  |       await expect(host.getByTestId('results-outcome')).toContainText('Forfeit win');
  50  |     } catch (err) {
  51  |       testErr = err;
  52  |     } finally {
  53  |       await host.goto('about:blank').catch(() => {});
  54  |       await guest.goto('about:blank').catch(() => {});
  55  |       await host.close().catch(() => {});
  56  |       await guest.close().catch(() => {});
  57  |       await Promise.race([hostCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  58  |       await Promise.race([guestCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  59  |     }
  60  |     if (testErr) throw testErr;
  61  |   });
  62  | 
  63  |   test('two consecutive matches with rematch roster change and host migration', async ({ browser }) => {
  64  |     test.setTimeout(90000);
  65  |     const ctx1 = await browser.newContext();
  66  |     const ctx2 = await browser.newContext();
  67  |     const ctx3 = await browser.newContext();
  68  |     const p1 = await ctx1.newPage();
  69  |     const p2 = await ctx2.newPage();
  70  |     const p3 = await ctx3.newPage();
  71  |     let testErr: unknown;
  72  | 
  73  |     try {
  74  |       await p1.goto('/');
  75  |       await p1.getByLabel('Nickname').fill('Alice');
  76  |       await p1.getByRole('button', { name: 'Create room' }).click();
  77  |       const roomCode = (await p1.getByTestId('room-code').textContent())!.trim();
  78  | 
  79  |       for (const [page, name] of [
  80  |         [p2, 'Bob'],
  81  |         [p3, 'Charlie'],
  82  |       ] as const) {
  83  |         await page.goto('/');
  84  |         await page.getByLabel('Nickname').fill(name);
  85  |         await page.getByLabel('Room code').fill(roomCode);
  86  |         await page.getByRole('button', { name: 'Join room' }).click();
  87  |         await expect(page.getByTestId('room-code')).toHaveText(roomCode);
  88  |       }
  89  | 
  90  |       await p1.getByRole('button', { name: 'Ready' }).click();
  91  |       await p2.getByRole('button', { name: 'Ready' }).click();
  92  |       await p3.getByRole('button', { name: 'Ready' }).click();
  93  |       await p1.getByRole('button', { name: 'Start match' }).click();
  94  | 
  95  |       await p1.getByRole('button', { name: 'Peek done' }).click();
  96  |       await p2.getByRole('button', { name: 'Peek done' }).click();
  97  |       await p3.getByRole('button', { name: 'Peek done' }).click();
  98  |       await expect(p1.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
  99  | 
  100 |       // Match 1: Alice calls Kabbo pre-draw (ends turn immediately); Bob & Charlie complete final turns
  101 |       await p1.getByRole('button', { name: 'Call Kabbo' }).click();
  102 | 
  103 |       await expect(p2.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
  104 |       await p2.getByRole('button', { name: 'Draw' }).click();
  105 |       await p2.getByRole('button', { name: 'Discard drawn' }).click();
  106 |       await p2.getByRole('button', { name: 'End turn' }).click();
  107 | 
  108 |       await expect(p3.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
```