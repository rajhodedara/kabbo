# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: first-match.spec.ts >> hands-off timeout: server auto-draws and discards on turn expiry and both browsers observe next turn
- Location: tests\e2e\first-match.spec.ts:97:1

# Error details

```
Error: browserContext.newPage: Target page, context or browser has been closed
```

# Test source

```ts
  3   | test('two-browser first match: create, join, peek, exchange, discard, call Kabbo, and identical results', async ({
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
  17  |     expect(roomCode).toMatch(/^[A-Z0-9]{6}$/);
  18  | 
  19  |     await guest.goto('/');
  20  |     await guest.getByLabel('Nickname').fill('Bob');
  21  |     await guest.getByLabel('Room code').fill(roomCode);
  22  |     await guest.getByRole('button', { name: 'Join room' }).click();
  23  |     await expect(guest.getByTestId('room-code')).toHaveText(roomCode);
  24  | 
  25  |     await host.getByRole('button', { name: 'Ready' }).click();
  26  |     await guest.getByRole('button', { name: 'Ready' }).click();
  27  |     await host.getByRole('button', { name: 'Start match' }).click();
  28  | 
  29  |     await expect(host.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
  30  |     await expect(guest.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
  31  | 
  32  |     // Host inspects own slot 0, dismisses, and finishes peek
  33  |     await host.locator('[data-testid$="-0"]').first().click();
  34  |     await expect(host.getByTestId('inspection-face')).toHaveCount(1);
  35  |     await expect(guest.getByTestId('inspection-face')).toHaveCount(0);
  36  |     await host.getByRole('button', { name: 'Dismiss inspection' }).click();
  37  |     await expect(host.getByTestId('inspection-face')).toHaveCount(0);
  38  |     await host.getByRole('button', { name: 'Peek done' }).click();
  39  |     await guest.getByRole('button', { name: 'Peek done' }).click();
  40  | 
  41  |     await expect(host.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
  42  |     await expect(host.getByTestId('draw-count')).toHaveText('Deck: 44');
  43  | 
  44  |     // Host draws and exchanges slot 0
  45  |     await host.getByRole('button', { name: 'Draw' }).click();
  46  |     await expect(host.getByTestId('pending-draw')).toBeVisible();
  47  |     await expect(guest.getByTestId('pending-draw')).toHaveCount(0);
  48  | 
  49  |     await host.screenshot({ path: 'docs/m3/first-match-playing.png' });
  50  | 
  51  |     await host.locator('[data-testid$="-0"]').first().click();
  52  |     await expect(host.getByTestId('pending-draw')).toHaveCount(0);
  53  |     await host.getByRole('button', { name: 'End turn' }).click();
  54  | 
  55  |     // Guest draws, discards, and ends turn
  56  |     await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
  57  |     await guest.getByRole('button', { name: 'Draw' }).click();
  58  |     await guest.getByRole('button', { name: 'Discard drawn' }).click();
  59  |     await guest.getByRole('button', { name: 'End turn' }).click();
  60  | 
  61  |     // Host calls Kabbo pre-draw (after 1.5s lock, ends turn immediately)
  62  |     await expect(host.getByRole('button', { name: 'Call Kabbo' })).toBeEnabled({ timeout: 5000 });
  63  |     await host.getByRole('button', { name: 'Call Kabbo' }).click();
  64  |     await expect(host.getByTestId('kabbo-badge')).toBeVisible();
  65  | 
  66  |     // Guest waits for 1.5s pre-draw lock, draws, discards, and ends turn
  67  |     await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
  68  |     await guest.getByRole('button', { name: 'Draw' }).click();
  69  |     await guest.getByRole('button', { name: 'Discard drawn' }).click();
  70  |     await guest.getByRole('button', { name: 'End turn' }).click();
  71  | 
  72  |     // After 3s FINAL_BURST_WAIT, both reach ENDED with identical results
  73  |     await expect(host.getByTestId('results')).toBeVisible({ timeout: 8000 });
  74  |     await expect(guest.getByTestId('results')).toBeVisible({ timeout: 8000 });
  75  | 
  76  |     const hostOutcome = await host.getByTestId('results-outcome').textContent();
  77  |     const guestOutcome = await guest.getByTestId('results-outcome').textContent();
  78  |     expect(hostOutcome).toEqual(guestOutcome);
  79  |     const hostScores = await host.getByTestId('results').locator('ol').textContent();
  80  |     const guestScores = await guest.getByTestId('results').locator('ol').textContent();
  81  |     expect(hostScores).toEqual(guestScores);
  82  | 
  83  |     await host.screenshot({ path: 'docs/m3/first-match-results.png' });
  84  |   } catch (err) {
  85  |     testErr = err;
  86  |   } finally {
  87  |     await host.goto('about:blank').catch(() => {});
  88  |     await guest.goto('about:blank').catch(() => {});
  89  |     await host.close().catch(() => {});
  90  |     await guest.close().catch(() => {});
  91  |     await Promise.race([hostCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  92  |     await Promise.race([guestCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  93  |   }
  94  |   if (testErr) throw testErr;
  95  | });
  96  | 
  97  | test('hands-off timeout: server auto-draws and discards on turn expiry and both browsers observe next turn', async ({
  98  |   browser,
  99  | }) => {
  100 |   test.setTimeout(90000);
  101 |   const hostCtx = await browser.newContext();
  102 |   const guestCtx = await browser.newContext();
> 103 |   const host = await hostCtx.newPage();
      |                              ^ Error: browserContext.newPage: Target page, context or browser has been closed
  104 |   const guest = await guestCtx.newPage();
  105 |   let testErr: unknown;
  106 | 
  107 |   try {
  108 |     await host.goto('/');
  109 |     await host.getByLabel('Nickname').fill('Alice');
  110 |     await host.getByRole('button', { name: 'Create room' }).click();
  111 |     const roomCode = (await host.getByTestId('room-code').textContent())!.trim();
  112 | 
  113 |     await guest.goto('/');
  114 |     await guest.getByLabel('Nickname').fill('Bob');
  115 |     await guest.getByLabel('Room code').fill(roomCode);
  116 |     await guest.getByRole('button', { name: 'Join room' }).click();
  117 | 
  118 |     await host.getByRole('button', { name: 'Ready' }).click();
  119 |     await guest.getByRole('button', { name: 'Ready' }).click();
  120 |     await host.getByRole('button', { name: 'Start match' }).click();
  121 | 
  122 |     await host.getByRole('button', { name: 'Peek done' }).click();
  123 |     await guest.getByRole('button', { name: 'Peek done' }).click();
  124 | 
  125 |     await expect(host.getByTestId('turn-player')).toHaveText('Turn: Alice');
  126 |     await expect(guest.getByTestId('turn-player')).toHaveText('Turn: Alice');
  127 | 
  128 |     // Take no action: 30s turn timeout auto-draws, auto-discards, and advances to Bob
  129 |     await expect(host.getByTestId('turn-player')).toHaveText('Turn: Bob', { timeout: 35000 });
  130 |     await expect(guest.getByTestId('turn-player')).toHaveText('Turn: Bob', { timeout: 35000 });
  131 |     await expect(host.getByTestId('draw-count')).toHaveText('Deck: 43');
  132 |     await expect(guest.getByTestId('top-discard')).not.toHaveText('Top: None');
  133 |   } catch (err) {
  134 |     testErr = err;
  135 |   } finally {
  136 |     await host.goto('about:blank').catch(() => {});
  137 |     await guest.goto('about:blank').catch(() => {});
  138 |     await host.close().catch(() => {});
  139 |     await guest.close().catch(() => {});
  140 |     await Promise.race([hostCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  141 |     await Promise.race([guestCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  142 |   }
  143 |   if (testErr) throw testErr;
  144 | });
  145 | 
```