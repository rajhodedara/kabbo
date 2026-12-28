# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: taps.spec.ts >> 150ms simulated RTT across both WebSocket legs exercises real gameplay and burst arbitration
- Location: tests\e2e\taps.spec.ts:76:1

# Error details

```
Error: browserContext.newPage: Target page, context or browser has been closed
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | 
  3   | test('direct-tap burst attempt shows explicit opportunity status and safe ack feedback', async ({
  4   |   browser,
  5   | }) => {
  6   |   const hostCtx = await browser.newContext();
  7   |   const guestCtx = await browser.newContext();
  8   |   const host = await hostCtx.newPage();
  9   |   const guest = await guestCtx.newPage();
  10  |   let testErr: unknown;
  11  | 
  12  |   try {
  13  |     await host.goto('/');
  14  |     await host.getByLabel('Nickname').fill('Alice');
  15  |     await host.getByRole('button', { name: 'Create room' }).click();
  16  |     const roomCode = (await host.getByTestId('room-code').textContent())!.trim();
  17  | 
  18  |     await guest.goto('/');
  19  |     await guest.getByLabel('Nickname').fill('Bob');
  20  |     await guest.getByLabel('Room code').fill(roomCode);
  21  |     await guest.getByRole('button', { name: 'Join room' }).click();
  22  | 
  23  |     await host.getByRole('button', { name: 'Ready' }).click();
  24  |     await guest.getByRole('button', { name: 'Ready' }).click();
  25  |     await host.getByRole('button', { name: 'Start match' }).click();
  26  | 
  27  |     await host.getByRole('button', { name: 'Peek done' }).click();
  28  |     await guest.getByRole('button', { name: 'Peek done' }).click();
  29  | 
  30  |     await host.getByRole('button', { name: 'Draw' }).click();
  31  |     await host.getByRole('button', { name: 'Discard drawn' }).click();
  32  | 
  33  |     await expect(guest.getByTestId('opportunity-status')).toHaveText('Burst: Open');
  34  | 
  35  |     // Guest directly taps own slot 0 to attempt a burst and observes safe feedback
  36  |     await guest.locator('[data-testid$="-0"]').first().click();
  37  |     await expect(guest.getByTestId('opportunity-status')).toBeVisible();
  38  |     await expect(guest.getByTestId('game-table')).toBeVisible();
  39  | 
  40  |     // Stale held press: hold pointer down on guest slot 0 while host draws & discards, then release -> zero commands
  41  |     const sentActions: string[] = [];
  42  |     await guest.routeWebSocket(/socket\.io/, (ws) => {
  43  |       const server = ws.connectToServer();
  44  |       ws.onMessage((msg) => {
  45  |         if (typeof msg === 'string' && msg.includes('BURST_ATTEMPT')) {
  46  |           sentActions.push(msg);
  47  |         }
  48  |         server.send(msg);
  49  |       });
  50  |       server.onMessage((msg) => ws.send(msg));
  51  |     });
  52  |     const slot0 = guest.locator('[data-testid$="-0"]').first();
  53  |     const box = (await slot0.boundingBox())!;
  54  |     await guest.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  55  |     await guest.mouse.down();
  56  |     await host.getByRole('button', { name: 'End turn' }).click().catch(() => {});
  57  |     // Wait for guest turn -> Draw -> Discard (changes opportunity discardId while mouse is down)
  58  |     await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
  59  |     await guest.getByRole('button', { name: 'Draw' }).click();
  60  |     await guest.getByRole('button', { name: 'Discard drawn' }).click();
  61  |     sentActions.length = 0;
  62  |     await guest.mouse.up();
  63  |     await new Promise((r) => setTimeout(r, 100));
  64  |     expect(sentActions).toHaveLength(0);
  65  |   } catch (err) {
  66  |     testErr = err;
  67  |   } finally {
  68  |     await host.goto('about:blank').catch(() => {});
  69  |     await guest.goto('about:blank').catch(() => {});
  70  |     await hostCtx.close().catch(() => {});
  71  |     await guestCtx.close().catch(() => {});
  72  |   }
  73  |   if (testErr) throw testErr;
  74  | });
  75  | 
  76  | test('150ms simulated RTT across both WebSocket legs exercises real gameplay and burst arbitration', async ({
  77  |   browser,
  78  | }) => {
  79  |   const hostCtx = await browser.newContext();
  80  |   const guestCtx = await browser.newContext();
  81  |   const host = await hostCtx.newPage();
> 82  |   const guest = await guestCtx.newPage();
      |                                ^ Error: browserContext.newPage: Target page, context or browser has been closed
  83  |   let testErr: unknown;
  84  |   let clientFrames = 0;
  85  |   let serverFrames = 0;
  86  | 
  87  |   for (const page of [host, guest]) {
  88  |     await page.routeWebSocket(/socket\.io/, (ws) => {
  89  |       const server = ws.connectToServer();
  90  |       ws.onMessage((msg) => {
  91  |         clientFrames++;
  92  |         setTimeout(() => server.send(msg), 75);
  93  |       });
  94  |       server.onMessage((msg) => {
  95  |         serverFrames++;
  96  |         setTimeout(() => ws.send(msg), 75);
  97  |       });
  98  |     });
  99  |   }
  100 | 
  101 |   try {
  102 |     await host.goto('/');
  103 |     await host.getByLabel('Nickname').fill('Alice');
  104 |     await host.getByRole('button', { name: 'Create room' }).click();
  105 |     const roomCode = (await host.getByTestId('room-code').textContent())!.trim();
  106 | 
  107 |     await guest.goto('/');
  108 |     await guest.getByLabel('Nickname').fill('Bob');
  109 |     await guest.getByLabel('Room code').fill(roomCode);
  110 |     await guest.getByRole('button', { name: 'Join room' }).click();
  111 |     await expect(guest.getByTestId('room-code')).toHaveText(roomCode);
  112 | 
  113 |     await host.getByRole('button', { name: 'Ready' }).click();
  114 |     await guest.getByRole('button', { name: 'Ready' }).click();
  115 |     await host.getByRole('button', { name: 'Start match' }).click();
  116 |     await host.getByRole('button', { name: 'Peek done' }).click();
  117 |     await guest.getByRole('button', { name: 'Peek done' }).click();
  118 |     await expect(host.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
  119 | 
  120 |     await host.getByRole('button', { name: 'Draw' }).click();
  121 |     await host.getByRole('button', { name: 'Discard drawn' }).click();
  122 |     await expect(guest.getByTestId('opportunity-status')).toHaveText('Burst: Open');
  123 | 
  124 |     // Both clients attempt a burst under simulated RTT; server arbitrates deterministically
  125 |     await Promise.all([
  126 |       host.locator('[data-testid$="-0"]').first().click(),
  127 |       guest.locator('[data-testid$="-0"]').first().click(),
  128 |     ]);
  129 |     await expect(host.getByTestId('game-table')).toBeVisible();
  130 |     await expect(guest.getByTestId('game-table')).toBeVisible();
  131 |     expect(clientFrames).toBeGreaterThan(0);
  132 |     expect(serverFrames).toBeGreaterThan(0);
  133 |   } catch (err) {
  134 |     testErr = err;
  135 |   } finally {
  136 |     await host.goto('about:blank').catch(() => {});
  137 |     await guest.goto('about:blank').catch(() => {});
  138 |     await hostCtx.close().catch(() => {});
  139 |     await guestCtx.close().catch(() => {});
  140 |   }
  141 |   if (testErr) throw testErr;
  142 | });
  143 | 
```