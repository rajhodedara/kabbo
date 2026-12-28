# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: privacy.spec.ts >> power inspection is visible only to actor and unmounted on dismissal across all contexts
- Location: tests\e2e\privacy.spec.ts:3:1

# Error details

```
Error: page.goto: Page crashed
Call log:
  - navigating to "http://127.0.0.1:5173/", waiting until "load"

```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | 
  3   | test('power inspection is visible only to actor and unmounted on dismissal across all contexts', async ({
  4   |   browser,
  5   | }) => {
  6   |   test.setTimeout(90000);
  7   |   const actorCtx = await browser.newContext();
  8   |   const targetCtx = await browser.newContext();
  9   |   const bystanderCtx = await browser.newContext();
  10  |   const actor = await actorCtx.newPage();
  11  |   const target = await targetCtx.newPage();
  12  |   const bystander = await bystanderCtx.newPage();
  13  |   let testErr: unknown;
  14  | 
  15  |   try {
> 16  |     await actor.goto('/');
      |                 ^ Error: page.goto: Page crashed
  17  |     await actor.getByLabel('Nickname').fill('Alice');
  18  |     await actor.getByRole('button', { name: 'Create room' }).click();
  19  |     const roomCode = (await actor.getByTestId('room-code').textContent())!.trim();
  20  | 
  21  |     for (const [page, name] of [
  22  |       [target, 'Bob'],
  23  |       [bystander, 'Cara'],
  24  |     ] as const) {
  25  |       await page.goto('/');
  26  |       await page.getByLabel('Nickname').fill(name);
  27  |       await page.getByLabel('Room code').fill(roomCode);
  28  |       await page.getByRole('button', { name: 'Join room' }).click();
  29  |       await expect(page.getByTestId('room-code')).toHaveText(roomCode);
  30  |     }
  31  | 
  32  |     await actor.getByRole('button', { name: 'Ready' }).click();
  33  |     await target.getByRole('button', { name: 'Ready' }).click();
  34  |     await bystander.getByRole('button', { name: 'Ready' }).click();
  35  |     await actor.getByRole('button', { name: 'Start match' }).click();
  36  | 
  37  |     await actor.getByRole('button', { name: 'Peek done' }).click();
  38  |     await target.getByRole('button', { name: 'Peek done' }).click();
  39  |     await bystander.getByRole('button', { name: 'Peek done' }).click();
  40  |     await expect(actor.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
  41  | 
  42  |     // Play turns until one player draws a power card (J, Q, or K) and activates it
  43  |     const pages = [
  44  |       { page: actor, name: 'Alice', others: [target, bystander] },
  45  |       { page: target, name: 'Bob', others: [actor, bystander] },
  46  |       { page: bystander, name: 'Cara', others: [actor, target] },
  47  |     ];
  48  | 
  49  |     let powerVerified = false;
  50  |     for (let step = 0; step < 24 && !powerVerified; step++) {
  51  |       const turnText = (await actor.getByTestId('turn-player').textContent()) ?? '';
  52  |       const active = pages.find((p) => turnText.includes(p.name))!;
  53  |       await expect(active.page.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
  54  |       await active.page.getByRole('button', { name: 'Draw' }).click();
  55  |       await expect(active.page.getByTestId('pending-draw')).toBeVisible();
  56  | 
  57  |       const usePowerBtn = active.page.getByRole('button', { name: 'Use power' });
  58  |       if ((await usePowerBtn.count()) > 0) {
  59  |         await usePowerBtn.click();
  60  |         const status = (await active.page.getByTestId('power-status').textContent()) ?? '';
  61  |         if (status.startsWith('JACK')) {
  62  |           await active.page.locator('[data-testid$="-0"]').first().click();
  63  |         } else {
  64  |           // Queen or King: click opponent slot (last hand's slot 0)
  65  |           await active.page.locator('[data-testid$="-0"]').last().click();
  66  |         }
  67  | 
  68  |         await expect(active.page.getByTestId('inspection-face')).toHaveCount(1);
  69  |         for (const other of active.others) {
  70  |           await expect(other.getByTestId('inspection-face')).toHaveCount(0);
  71  |         }
  72  | 
  73  |         await active.page.getByRole('button', { name: 'Dismiss inspection' }).click();
  74  |         for (const p of [actor, target, bystander]) {
  75  |           await expect(p.getByTestId('inspection-face')).toHaveCount(0);
  76  |         }
  77  |         powerVerified = true;
  78  |         break;
  79  |       }
  80  | 
  81  |       await active.page.getByRole('button', { name: 'Discard drawn' }).click();
  82  |       await active.page.getByRole('button', { name: 'End turn' }).click();
  83  |       await expect(actor.getByTestId('turn-player')).not.toContainText(active.name, { timeout: 5000 });
  84  |     }
  85  | 
  86  |     expect(powerVerified).toBe(true);
  87  |   } catch (err) {
  88  |     testErr = err;
  89  |   } finally {
  90  |     await actor.goto('about:blank').catch(() => {});
  91  |     await target.goto('about:blank').catch(() => {});
  92  |     await bystander.goto('about:blank').catch(() => {});
  93  |     await actor.close().catch(() => {});
  94  |     await target.close().catch(() => {});
  95  |     await bystander.close().catch(() => {});
  96  |     await Promise.race([actorCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  97  |     await Promise.race([targetCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  98  |     await Promise.race([bystanderCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  99  |   }
  100 |   if (testErr) throw testErr;
  101 | });
  102 | 
  103 | test('delayed WebSocket snapshot (3600ms) never mounts an expired private inspection in the DOM', async ({
  104 |   browser,
  105 | }) => {
  106 |   const hostCtx = await browser.newContext();
  107 |   const guestCtx = await browser.newContext();
  108 |   const host = await hostCtx.newPage();
  109 |   const guest = await guestCtx.newPage();
  110 |   let testErr: unknown;
  111 |   let delayStateFrames = false;
  112 | 
  113 |   await host.routeWebSocket(/socket\.io/, (ws) => {
  114 |     const server = ws.connectToServer();
  115 |     ws.onMessage((msg) => server.send(msg));
  116 |     server.onMessage((msg) => {
```