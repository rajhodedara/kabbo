# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: privacy.spec.ts >> power inspection is visible only to actor and unmounted on expiry across all contexts
- Location: tests\e2e\privacy.spec.ts:3:1

# Error details

```
TypeError: Cannot read properties of undefined (reading 'page')
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | 
  3   | test('power inspection is visible only to actor and unmounted on expiry across all contexts', async ({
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
  16  |     await actor.goto('/');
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
> 53  |       await expect(active.page.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
      |                           ^ TypeError: Cannot read properties of undefined (reading 'page')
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
  73  |         for (const p of [actor, target, bystander]) {
  74  |           await expect(p.getByTestId('inspection-face')).toHaveCount(0, { timeout: 7000 });
  75  |         }
  76  |         powerVerified = true;
  77  |         break;
  78  |       }
  79  | 
  80  |       await active.page.getByRole('button', { name: 'Discard drawn' }).click();
  81  |       await expect(actor.getByTestId('turn-player')).not.toContainText(active.name, { timeout: 8000 });
  82  |     }
  83  | 
  84  |     expect(powerVerified).toBe(true);
  85  |   } catch (err) {
  86  |     testErr = err;
  87  |   } finally {
  88  |     await actor.goto('about:blank').catch(() => {});
  89  |     await target.goto('about:blank').catch(() => {});
  90  |     await bystander.goto('about:blank').catch(() => {});
  91  |     await actor.close().catch(() => {});
  92  |     await target.close().catch(() => {});
  93  |     await bystander.close().catch(() => {});
  94  |     await Promise.race([actorCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  95  |     await Promise.race([targetCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  96  |     await Promise.race([bystanderCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  97  |   }
  98  |   if (testErr) throw testErr;
  99  | });
  100 | 
  101 | test('delayed WebSocket snapshot (3600ms) never mounts an expired private inspection in the DOM', async ({
  102 |   browser,
  103 | }) => {
  104 |   const hostCtx = await browser.newContext();
  105 |   const guestCtx = await browser.newContext();
  106 |   const host = await hostCtx.newPage();
  107 |   const guest = await guestCtx.newPage();
  108 |   let testErr: unknown;
  109 |   let delayStateFrames = false;
  110 |   let forwardedGrant = false;
  111 | 
  112 |   await host.routeWebSocket(/socket\.io/, (ws) => {
  113 |     const server = ws.connectToServer();
  114 |     ws.onMessage((msg) => server.send(msg));
  115 |     server.onMessage((msg) => {
  116 |       if (delayStateFrames && typeof msg === 'string' && msg.includes('"activeInspections"')) {
  117 |         const hasGrant = /"activeInspections":\[\{/.test(msg);
  118 |         setTimeout(() => {
  119 |           ws.send(msg);
  120 |           if (hasGrant) forwardedGrant = true;
  121 |         }, 3600);
  122 |       } else {
  123 |         ws.send(msg);
  124 |       }
  125 |     });
  126 |   });
  127 | 
  128 |   try {
  129 |     await host.goto('/');
  130 |     await host.getByLabel('Nickname').fill('Alice');
  131 |     await host.getByRole('button', { name: 'Create room' }).click();
  132 |     const roomCode = (await host.getByTestId('room-code').textContent())!.trim();
  133 | 
  134 |     await guest.goto('/');
  135 |     await guest.getByLabel('Nickname').fill('Bob');
  136 |     await guest.getByLabel('Room code').fill(roomCode);
  137 |     await guest.getByRole('button', { name: 'Join room' }).click();
  138 | 
  139 |     await host.getByRole('button', { name: 'Ready' }).click();
  140 |     await guest.getByRole('button', { name: 'Ready' }).click();
  141 |     await host.getByRole('button', { name: 'Start match' }).click();
  142 |     await expect(host.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
  143 | 
  144 |     // Enable 3600ms delay on state frames carrying activeInspections
  145 |     await host.evaluate(() => {
  146 |       document.body.dataset.inspectionMounted = 'false';
  147 |       new MutationObserver((records) => {
  148 |         for (const record of records) {
  149 |           for (const node of record.addedNodes) {
  150 |             if (node instanceof Element && (
  151 |               node.matches('[data-testid=inspection-face]') ||
  152 |               node.querySelector('[data-testid=inspection-face]')
  153 |             )) document.body.dataset.inspectionMounted = 'true';
```