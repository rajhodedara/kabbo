# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: privacy.spec.ts >> delayed WebSocket snapshot (3600ms) never mounts an expired private inspection in the DOM
- Location: tests\e2e\privacy.spec.ts:103:1

# Error details

```
Error: browserContext.newPage: Target page, context or browser has been closed
```

# Test source

```ts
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
> 109 |   const guest = await guestCtx.newPage();
      |                                ^ Error: browserContext.newPage: Target page, context or browser has been closed
  110 |   let testErr: unknown;
  111 |   let delayStateFrames = false;
  112 | 
  113 |   await host.routeWebSocket(/socket\.io/, (ws) => {
  114 |     const server = ws.connectToServer();
  115 |     ws.onMessage((msg) => server.send(msg));
  116 |     server.onMessage((msg) => {
  117 |       if (delayStateFrames && typeof msg === 'string' && msg.includes('"activeInspections"') && msg.includes('"card"')) {
  118 |         setTimeout(() => ws.send(msg), 3600);
  119 |       } else {
  120 |         ws.send(msg);
  121 |       }
  122 |     });
  123 |   });
  124 | 
  125 |   try {
  126 |     await host.goto('/');
  127 |     await host.getByLabel('Nickname').fill('Alice');
  128 |     await host.getByRole('button', { name: 'Create room' }).click();
  129 |     const roomCode = (await host.getByTestId('room-code').textContent())!.trim();
  130 | 
  131 |     await guest.goto('/');
  132 |     await guest.getByLabel('Nickname').fill('Bob');
  133 |     await guest.getByLabel('Room code').fill(roomCode);
  134 |     await guest.getByRole('button', { name: 'Join room' }).click();
  135 | 
  136 |     await host.getByRole('button', { name: 'Ready' }).click();
  137 |     await guest.getByRole('button', { name: 'Ready' }).click();
  138 |     await host.getByRole('button', { name: 'Start match' }).click();
  139 |     await expect(host.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
  140 | 
  141 |     // Enable 3600ms delay on state frames carrying activeInspections
  142 |     delayStateFrames = true;
  143 |     await host.locator('[data-testid$="-0"]').first().click();
  144 | 
  145 |     // Wait past the 3600ms delayed arrival + 500ms buffer: expired face must NEVER appear in DOM
  146 |     await new Promise((r) => setTimeout(r, 4200));
  147 |     await expect(host.getByTestId('inspection-face')).toHaveCount(0);
  148 |   } catch (err) {
  149 |     testErr = err;
  150 |   } finally {
  151 |     await host.goto('about:blank').catch(() => {});
  152 |     await guest.goto('about:blank').catch(() => {});
  153 |     await host.close().catch(() => {});
  154 |     await guest.close().catch(() => {});
  155 |     await Promise.race([hostCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  156 |     await Promise.race([guestCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  157 |   }
  158 |   if (testErr) throw testErr;
  159 | });
  160 | 
```